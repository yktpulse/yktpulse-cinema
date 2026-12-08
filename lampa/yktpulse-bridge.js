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

    // User-requested Lampa extensions. The upstream Lampa core hard-blocks bylampa.github.io;
    // do not bypass that block. The other eight are installed through the official Plugins API.
    var configuredPlugins = [
        { name: 'ByLampa Cinema', url: 'https://bylampa.github.io/cinema.js', blocked: true, reason: 'Заблокирован встроенным чёрным списком Lampa' },
        { name: 'Lampa Stream Mod', url: 'https://lampa.stream/modss' },
        { name: 'Online Mod', url: 'https://nb557.github.io/plugins/online_mod.js' },
        { name: 'Showy', url: 'https://showy.online/m.js' },
        { name: 'LLPP VOD', url: 'https://llpp.in/v/vod.js' },
        { name: 'Free', url: 'https://nb557.github.io/plugins/free.js' },
        { name: 'NMPRS', url: 'https://num.jac-red.ru/plugin/nmprs.js' },
        { name: 'Smotret24', url: 'https://smotret24.ru/online.js' },
        { name: 'Synology NAS', url: 'https://and7ey.github.io/lampa/synology_nas.js' }
    ];
    var pluginInstallStarted = false;
    var pluginInstallReady = false;
    var pluginInstallStartedAt = 0;

    function pluginList() {
        var manager = window.Lampa && Lampa.Plugins;
        if (!manager || typeof manager.get !== 'function') return [];
        var list = manager.get();
        return Array.isArray(list) ? list : [];
    }

    function installConfiguredPlugins() {
        if (pluginInstallStarted || !window.Lampa || !Lampa.Plugins ||
            typeof Lampa.Plugins.add !== 'function' || typeof Lampa.Plugins.get !== 'function') return;
        pluginInstallStarted = true;
        pluginInstallStartedAt = Date.now();
        var existing = pluginList();
        configuredPlugins.forEach(function (item) {
            if (item.blocked) return;
            var found = existing.find(function (entry) { return entry && entry.url === item.url; });
            if (found) {
                if (found.status === 0) {
                    found.status = 1;
                    if (typeof Lampa.Plugins.save === 'function') Lampa.Plugins.save();
                    if (typeof Lampa.Plugins.push === 'function') Lampa.Plugins.push(found);
                }
            } else {
                Lampa.Plugins.add({ url: item.url, status: 1 });
            }
        });
        pluginInstallReady = true;
        console.info('YKTPULSE: requested Lampa extensions queued', configuredPlugins.length - 1);
    }

    function getConfiguredPluginStatuses(diagnostic) {
        var loaded = diagnostic.loaded || [];
        var errors = diagnostic.errors || [];
        return configuredPlugins.map(function (item) {
            if (item.blocked) return { name: item.name, url: item.url, status: 'blocked', message: item.reason };
            if (loaded.indexOf(item.url) >= 0) return { name: item.name, url: item.url, status: 'loaded', message: 'JS загружен Lampa' };
            if (errors.indexOf(item.url) >= 0) return { name: item.name, url: item.url, status: 'error', message: 'Lampa не смогла загрузить JS' };
            if (Date.now() - pluginInstallStartedAt > 14000) return { name: item.name, url: item.url, status: 'timeout', message: 'Нет подтверждения загрузки за 14 секунд' };
            return { name: item.name, url: item.url, status: 'pending', message: 'Ожидаем ответ Lampa' };
        });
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
        var ready = typeof manager.loaded === 'function' &&
            typeof manager.errors === 'function' &&
            typeof manager.awaits === 'function';
        var loaded = ready ? manager.loaded() : [];
        var errors = ready ? manager.errors() : [];
        var pending = ready ? manager.awaits() : [];
        return {
            managerReady: ready,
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

        var diagnostic = getPluginDiagnostics();
        if (!diagnostic.managerReady) return false;
        installConfiguredPlugins();
        var plugins = getVideoPlugins();
        var elapsed = Date.now() - startedAt;
        var pluginStatuses = getConfiguredPluginStatuses(diagnostic);
        var configuredSettled = pluginStatuses.every(function (item) { return item.status === 'loaded' || item.status === 'error' || item.status === 'blocked' || item.status === 'timeout'; });
        var managerSettled = diagnostic.pending.length > 0 && diagnostic.loaded.length + diagnostic.errors.length >= diagnostic.pending.length;
        var emptyQueueStable = diagnostic.pending.length === 0 && elapsed >= 6500;
        var timedOut = elapsed >= 14000;

        if (!configuredSettled && !managerSettled && !emptyQueueStable && !timedOut) return false;

        var manifestPlugins = window.Lampa && Lampa.Manifest && Array.isArray(Lampa.Manifest.plugins)
            ? Lampa.Manifest.plugins : [];
        readySent = true;
        send('YKT_LAMPA_READY', {
            plugins: plugins,
            loaded: diagnostic.loaded,
            errors: diagnostic.errors,
            pending: diagnostic.pending.length,
            managerReady: diagnostic.managerReady,
            manifestPluginCount: manifestPlugins.length,
            manifestPluginNames: manifestPlugins.map(function (plugin) {
                return String(plugin && (plugin.name || plugin.title) || 'Дополнение');
            }).slice(0, 20),
            playerBridge: playerWrapped,
            timedOut: timedOut,
            elapsedMs: elapsed,
            pluginNames: plugins.map(function (plugin) { return plugin.name; }),
            pluginStatuses: pluginStatuses,
            configuredPluginCount: configuredPlugins.length,
            configuredLoadedCount: pluginStatuses.filter(function (item) { return item.status === 'loaded'; }).length
        });
        return true;
    }

    var attempts = 0;
    var timer = setInterval(function () {
        attempts++;
        if (announce() || attempts > 56) {
            clearInterval(timer);
            if (attempts > 56 && !readySent) {
                send('YKT_LAMPA_ERROR', {
                    message: 'Не удалось получить состояние видеоплагинов Lampa. Проверь доступность расширений и повтори попытку.'
                });
            }
        }
    }, 500);
})();
