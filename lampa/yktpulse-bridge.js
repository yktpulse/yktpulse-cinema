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

    function send(typeName, payload) {
        try {
            window.parent.postMessage({ yktpulse: true, type: typeName, payload: payload || {} }, window.location.origin);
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

    function getVideoPlugins() {
        var plugins = window.Lampa && Lampa.Manifest && Lampa.Manifest.plugins;
        if (!Array.isArray(plugins)) return [];
        return plugins.filter(function (plugin) {
            // Some source extensions register their context launcher under a
            // plugin type other than "video". Only expose extensions that
            // explicitly implement Lampa's context-launch callback.
            return plugin && typeof plugin.onContextLauch === 'function';
        }).map(function (plugin, index) {
            return {
                index: index,
                name: String(plugin.name || plugin.title || 'Источник ' + (index + 1)),
                subtitle: String(plugin.subtitle || plugin.description || '')
            };
        });
    }

    function launchPlugin(index) {
        var plugins = window.Lampa && Lampa.Manifest && Lampa.Manifest.plugins;
        var available = Array.isArray(plugins) ? plugins.filter(function (plugin) {
            return plugin && typeof plugin.onContextLauch === 'function';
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
                plugin.onContextLauch(card);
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
        if (event.origin !== window.location.origin || event.source !== window.parent) return;
        var message = event.data;
        if (!message || !message.yktpulse) return;
        if (message.type === 'YKT_LAMPA_LAUNCH') launchPlugin(message.payload && message.payload.index);
        if (message.type === 'YKT_LAMPA_RESET') launched = false;
    });

    function announce() {
        if (readySent) return true;
        wrapPlayer();

        var plugins = getVideoPlugins();
        var loaded = Lampa.Plugins && typeof Lampa.Plugins.loaded === 'function' ? Lampa.Plugins.loaded() : [];
        var errors = Lampa.Plugins && typeof Lampa.Plugins.errors === 'function' ? Lampa.Plugins.errors() : [];
        var pending = Lampa.Plugins && typeof Lampa.Plugins.awaits === 'function' ? Lampa.Plugins.awaits() : [];
        var settled = Array.isArray(pending) && pending.length > 0 && (loaded.length + errors.length >= pending.length);

        // Wait until Lampa has finished attempting the configured plugin scripts.
        if (!plugins.length && !settled) return false;

        readySent = true;
        send('YKT_LAMPA_READY', {
            plugins: plugins,
            loaded: loaded,
            errors: errors,
            pending: pending.length,
            playerBridge: playerWrapped
        });
        return true;
    }

    if (window.appready && announce()) return;
    if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') {
                var attempts = 0;
                var timer = setInterval(function () {
                    attempts++;
                    if (announce() || attempts > 80) {
                        clearInterval(timer);
                        if (attempts > 80) send('YKT_LAMPA_ERROR', { message: 'Lampa запустилась, но видеоплагины не зарегистрировались.' });
                    }
                }, 500);
            }
        });
    }
    var attempts = 0;
    var timer = setInterval(function () {
        attempts++;
        if (announce() || attempts > 120) {
            clearInterval(timer);
            if (attempts > 120) send('YKT_LAMPA_ERROR', { message: 'Не удалось дождаться загрузки видеоплагинов Lampa.' });
        }
    }, 500);
})();
