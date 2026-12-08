(function () {
    'use strict';

    var params = new URLSearchParams(window.location.search);
    var tmdb = params.get('tmdb');
    var type = params.get('type') === 'tv' ? 'tv' : 'movie';
    if (!tmdb || !/^\d+$/.test(tmdb)) return;

    var title = params.get('title') || '';
    var originalTitle = params.get('originalTitle') || title;
    var year = params.get('year') || '';
    var poster = params.get('poster') || '';
    var season = Number(params.get('season'));
    var episode = Number(params.get('episode'));
    var card = {
        id: Number(tmdb),
        source: 'tmdb',
        title: title,
        original_title: originalTitle,
        name: title,
        original_name: originalTitle,
        release_date: year ? year + '-01-01' : '',
        first_air_date: year ? year + '-01-01' : '',
        poster_path: poster
    };
    if (type === 'tv') {
        delete card.title;
        delete card.original_title;
        if (Number.isInteger(season) && season > 0) card.episode_season = season;
        if (Number.isInteger(episode) && episode > 0) card.episode_number = episode;
    } else {
        delete card.name;
        delete card.original_name;
    }

    var launched = false;
    var playerWrapped = false;
    var readySent = false;
    var selectWrapped = false;

    function send(typeName, payload) {
        try {
            window.parent.postMessage({ yktpulse: true, type: typeName, payload: payload || {} }, 'https://yktpulse.github.io');
        } catch (error) {
            console.error('YKTPULSE bridge postMessage failed', error);
        }
    }

    function wrapPlayer() {
        if (playerWrapped || !window.Lampa || !Lampa.Player || typeof Lampa.Player.play !== 'function') return;
        var originalPlay = Lampa.Player.play;
        Lampa.Player.play = function (data) {
            data = data || {};
            var url = typeof data.url === 'string' ? data.url : '';
            if (!url || !/^https?:\/\//i.test(url)) {
                send('YKT_LAMPA_ERROR', { message: data.torrent_hash ? 'Этот источник требует отдельный торрент-сервер и не может быть передан встроенному видеоплееру.' : 'Плагин не передал прямую ссылку на видео.' });
                return;
            }
            send('YKT_LAMPA_STREAM', {
                url: url,
                title: data.title || data.name || title,
                quality: data.quality || '',
                subtitles: Array.isArray(data.subtitles) ? data.subtitles : [],
                type: /\.m3u8(?:$|[?#])/i.test(url) ? 'hls' : (/\.mp4(?:$|[?#])/i.test(url) ? 'mp4' : 'auto')
            });
        };
        Lampa.Player.play.__yktpulseOriginal = originalPlay;
        playerWrapped = true;
        console.info('YKTPULSE: Lampa.Player.play bridge installed');
    }

    function wrapSelect() {
        if (selectWrapped || !window.Lampa || !Lampa.Select || typeof Lampa.Select.show !== 'function') return;
        var originalShow = Lampa.Select.show;
        Lampa.Select.show = function (object) {
            object = object || {};
            var sourceItems = Array.isArray(object.items) ? object.items : [];
            var visible = [];
            sourceItems.forEach(function (item, index) {
                if (!item || item.hide || item.separator) return;
                visible.push({
                    sourceIndex: index,
                    title: String(item.title || item.name || ('Вариант ' + (visible.length + 1))).slice(0, 180),
                    subtitle: String(item.subtitle || item.description || '').slice(0, 220),
                    selected: !!item.selected,
                    disabled: !!item.noenter
                });
            });
            send('YKT_LAMPA_CHOICES', {
                title: String(object.title || 'Выберите вариант').slice(0, 180),
                items: visible
            });
            return originalShow.apply(this, arguments);
        };
        selectWrapped = true;
        console.info('YKTPULSE: native selection bridge installed');
    }

    function getVideoPlugins() {
        var plugins = window.Lampa && Lampa.Manifest && Lampa.Manifest.plugins;
        if (!Array.isArray(plugins)) return [];
        return plugins.filter(function (plugin) {
            return plugin && (typeof plugin.onContextLauch === 'function' || typeof plugin.onContextLaunch === 'function');
        }).map(function (plugin) {
            return {
                name: String(plugin.name || plugin.title || 'Видеоплагин'),
                subtitle: String(plugin.subtitle || plugin.description || '')
            };
        });
    }

    function getPluginDiagnostics() {
        var manager = window.Lampa && Lampa.Plugins || {};
        var loaded = typeof manager.loaded === 'function' ? manager.loaded() : [];
        var errors = typeof manager.errors === 'function' ? manager.errors() : [];
        var pending = typeof manager.awaits === 'function' ? manager.awaits() : [];
        return {
            loaded: Array.isArray(loaded) ? loaded : [],
            errors: Array.isArray(errors) ? errors : [],
            pending: Array.isArray(pending) ? pending : []
        };
    }

    function launchPlugin(index) {
        var plugins = window.Lampa && Lampa.Manifest && Lampa.Manifest.plugins;
        var available = Array.isArray(plugins) ? plugins.filter(function (plugin) {
            return plugin && (typeof plugin.onContextLauch === 'function' || typeof plugin.onContextLaunch === 'function');
        }) : [];
        var plugin = available[Number(index)];
        if (!plugin) {
            send('YKT_LAMPA_ERROR', { message: 'Выбранный видеоплагин не загрузился. Проверь его доступность в Lampa.' });
            return;
        }
        if (launched) return;
        launched = true;
        wrapPlayer();

        function run(imdbId) {
            if (imdbId) card.imdb_id = imdbId;
            try {
                (plugin.onContextLauch || plugin.onContextLaunch).call(plugin, card);
                console.info('YKTPULSE: launched Lampa plugin', plugin.name);
            } catch (error) {
                launched = false;
                send('YKT_LAMPA_ERROR', { message: 'Ошибка плагина ' + (plugin.name || '') + ': ' + (error.message || error) });
            }
        }

        if (!card.imdb_id && Lampa.TMDB && typeof Lampa.TMDB.external_imdb_id === 'function') {
            Lampa.TMDB.external_imdb_id({ type: type, id: card.id }, function (imdbId) {
                run(imdbId);
            });
        } else run(card.imdb_id);
    }

    window.addEventListener('message', function (event) {
        if (event.origin !== 'https://yktpulse.github.io' || event.source !== window.parent) return;
        var message = event.data;
        if (!message || !message.yktpulse) return;
        if (message.type === 'YKT_LAMPA_LAUNCH') launchPlugin(message.payload && message.payload.index);
        if (message.type === 'YKT_LAMPA_SELECT_CHOICE') {
            var index = Number(message.payload && message.payload.index);
            if (Number.isInteger(index) && Lampa.Select && typeof Lampa.Select.render === 'function') {
                var rows = Lampa.Select.render().find('.selector');
                var target = rows.eq(index);
                if (target.length) target.trigger('hover:enter');
            }
        }
        if (message.type === 'YKT_LAMPA_RESET') {
            launched = false;
            if (Lampa.Select && typeof Lampa.Select.closeAll === 'function') Lampa.Select.closeAll();
        }
    });

    var startedAt = Date.now();

    function announce() {
        if (readySent) return true;
        if (!window.Lampa) return false;
        wrapPlayer();
        wrapSelect();

        var plugins = getVideoPlugins();
        var manager = Lampa.Plugins || {};
        var loaded = typeof manager.loaded === 'function' ? manager.loaded() : [];
        var errors = typeof manager.errors === 'function' ? manager.errors() : [];
        var pending = typeof manager.awaits === 'function' ? manager.awaits() : [];
        loaded = Array.isArray(loaded) ? loaded : [];
        errors = Array.isArray(errors) ? errors : [];
        pending = Array.isArray(pending) ? pending : [];
        var settled = pending.length > 0 && (loaded.length + errors.length >= pending.length);
        var timedOut = Date.now() - startedAt >= 18000;

        // Always return a definitive status after 18 seconds. A failed
        // extension host must never leave the parent page spinning forever.
        if (!plugins.length && !settled && !timedOut) return false;

        readySent = true;
        send('YKT_LAMPA_READY', {
            plugins: plugins,
            loaded: loaded,
            errors: errors,
            pending: pending.length,
            playerBridge: playerWrapped,
            timedOut: timedOut
        });
        return true;
    }

    var attempts = 0;
    var timer = setInterval(function () {
        attempts++;
        if (announce() || attempts > 60) {
            clearInterval(timer);
            if (attempts > 60 && !readySent) {
                send('YKT_LAMPA_ERROR', { message: 'Не удалось получить состояние видеоплагинов Lampa. Проверь доступность расширений и повтори попытку.' });
            }
        }
    }, 500);
})();
