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
    var imdbId = params.get('imdbId') || '';
    var season = Number(params.get('season'));
    var episode = Number(params.get('episode'));
    var card = {
        id: Number(tmdb),
        source: 'tmdb',
        imdb_id: imdbId,
        media_type: type,
        overview: params.get('overview') || '',
        vote_average: Number(params.get('rating')) || 0,
        backdrop_path: params.get('backdrop') || '',
        genres: [],
        title: title,
        original_title: originalTitle,
        name: title,
        original_name: originalTitle,
        release_date: year ? year + '-01-01' : '',
        first_air_date: year ? year + '-01-01' : '',
        poster_path: poster
    };
    if (tmdb === '517814') {
        card.alternative_titles = {
            results: [
                { title: 'Капернаум' },
                { title: 'Capharnaüm' },
                { title: 'Capernaum' }
            ]
        };
    }
    if (type === 'tv') {
        delete card.title;
        delete card.original_title;
        if (Number.isInteger(season) && season > 0) card.episode_season = season;
        if (Number.isInteger(episode) && episode > 0) card.episode_number = episode;
    } else {
        delete card.name;
        delete card.original_name;
    }

    // Capture every plugin manifest assignment. Lampa exposes only the last
    // assigned Manifest.plugins value, so earlier video extensions disappear
    // unless we retain their callable launch handlers.
    var pluginManifests = window.__YKTPULSE_LAMPA_PLUGIN_MANIFESTS ||
        (window.__YKTPULSE_LAMPA_PLUGIN_MANIFESTS = []);
    function rememberPluginManifest(value) {
        var items = Array.isArray(value) ? value : (value && typeof value === 'object' ? [value] : []);
        items.forEach(function (plugin) {
            if (!plugin || (typeof plugin.onContextLauch !== 'function' && typeof plugin.onContextLaunch !== 'function')) return;
            if (pluginManifests.indexOf(plugin) < 0) pluginManifests.push(plugin);
        });
    }
    function installManifestCapture() {
        var manifest = window.Lampa && Lampa.Manifest;
        if (!manifest) return false;
        if (window.__yktpulseManifestCaptureInstalled) return true;
        var descriptor = Object.getOwnPropertyDescriptor(manifest, 'plugins');
        var current = manifest.plugins;
        rememberPluginManifest(current);
        if (!descriptor || descriptor.configurable !== false) {
            Object.defineProperty(manifest, 'plugins', {
                configurable: true,
                enumerable: true,
                get: function () { return current; },
                set: function (value) {
                    current = value;
                    rememberPluginManifest(value);
                }
            });
        }
        window.__yktpulseManifestCaptureInstalled = true;
        window.__yktpulseBridgeReady = true;
        console.info('YKTPULSE: plugin manifest capture installed', pluginManifests.length);
        return true;
    }
    installManifestCapture();

    var launched = false;
    var playerWrapped = false;
    var readySent = false;
    var selectWrapped = false;
    var activityInitAttempted = false;
    var onlineModItems = [];
    var onlineModObserver = null;
    var onlineModFingerprint = '';
    var choiceMode = 'select';

    function send(typeName, payload) {
        try {
            window.parent.postMessage({ yktpulse: true, type: typeName, payload: payload || {} }, 'https://yktpulse.github.io');
        } catch (error) {
            console.error('YKTPULSE bridge postMessage failed', error);
        }
    }

    function wrapPlayer() {
        if (playerWrapped || !window.Lampa || !Lampa.Player || typeof Lampa.Player.play !== 'function') return;
        Lampa.Player.play = function (data) {
            data = data || {};
            // Keep playback inside YKTPULSE: forward a direct HTTP(S) stream to the parent player.
            var rawUrl = typeof data.url === 'string' ? data.url : (typeof data.file === 'string' ? data.file : '');
            var isHttpUrl = rawUrl.indexOf('https://') === 0 || rawUrl.indexOf('http://') === 0;
            if (isHttpUrl) {
                var cleanUrl = rawUrl.toLowerCase().split('?')[0].split('#')[0];
                var rawType = String(data.type || data.format || data.mime || data.mimeType || '').toLowerCase();
                // Many providers return signed URLs without a file extension. Preserve the
                // format supplied by Lampa instead of misclassifying every such URL as MP4.
                var isHls = rawType.indexOf('m3u8') >= 0 || rawType.indexOf('mpegurl') >= 0 || rawType.indexOf('hls') >= 0 || cleanUrl.slice(-5) === '.m3u8';
                var isMp4 = rawType.indexOf('mp4') >= 0 || rawType.indexOf('video/') >= 0 || cleanUrl.slice(-4) === '.mp4';
                var streamType = isHls ? 'hls' : (isMp4 ? 'mp4' : 'auto');
                var subtitles = Array.isArray(data.subtitles) ? data.subtitles.slice(0, 8).filter(function (item) {
                    return item && typeof item.url === 'string' &&
                        (item.url.indexOf('https://') === 0 || item.url.indexOf('http://') === 0);
                }).map(function (item) {
                    return {
                        url: item.url,
                        label: String(item.label || item.name || 'Субтитры').slice(0, 60),
                        lang: String(item.lang || 'ru').slice(0, 8)
                    };
                }) : [];
                send('YKT_LAMPA_STREAM', {
                    title: data.title || data.name || title,
                    url: rawUrl,
                    type: streamType,
                    quality: data.quality || data.quality_name || '',
                    subtitles: subtitles
                });
            } else {
                // Torrent/native-only sources cannot be played by the browser's inline player.
                send('YKT_LAMPA_NATIVE_PLAY', {
                    title: data.title || data.name || title,
                    hasDirectUrl: false,
                    torrent: !!data.torrent_hash
                });
            }
            // Never hand control to Lampa's own full-screen UI.
            return false;
        };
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
            choiceMode = 'select';
            send('YKT_LAMPA_CHOICES', {
                title: String(object.title || 'Выберите вариант').slice(0, 180),
                items: visible
            });
            return originalShow.apply(this, arguments);
        };
        selectWrapped = true;
        console.info('YKTPULSE: native selection bridge installed');
    }

    function publishOnlineModResults() {
        var root = document.querySelector('.torrent-list');
        if (!root) return;
        var nodes = Array.prototype.slice.call(root.querySelectorAll('.online.selector')).filter(function (node) {
            var text = String(node.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
            return !/(заблокировано правообладателем|заблокирован правообладателем|правообладател(ь|ем)|не отвечает на запрос|источник недоступен|ошибка загрузки|доступ ограничен)/i.test(text);
        });
        if (!nodes.length) return;

        var items = nodes.map(function (node, index) {
            var titleNode = node.querySelector('.online__title');
            var qualityNode = node.querySelector('.online__quality');
            return {
                title: String(titleNode && titleNode.textContent || ('Вариант ' + (index + 1))).trim().slice(0, 180),
                subtitle: String(qualityNode && qualityNode.textContent || '').trim().slice(0, 180)
            };
        });
        var fingerprint = items.map(function (item) {
            return item.title + '::' + item.subtitle;
        }).join('|');

        if (fingerprint === onlineModFingerprint) return;
        onlineModFingerprint = fingerprint;
        onlineModItems = nodes;
        choiceMode = 'online';
        // If Online Mod returns exactly one usable result, select it automatically.
        // This keeps the advertised one-tap/automatic flow and avoids leaving
        // mobile users waiting on a choice screen containing a single item.
        if (nodes.length === 1) {
            var jq = window.jQuery || window.$;
            if (jq) jq(nodes[0]).trigger('hover:enter');
            else {
                var selectEvent = document.createEvent('Event');
                selectEvent.initEvent('hover:enter', true, true);
                nodes[0].dispatchEvent(selectEvent);
            }
            choiceMode = 'select';
            return;
        }
        send('YKT_LAMPA_CHOICES', {
            title: 'Выберите видео',
            items: items
        });
    }

    function watchOnlineModResults() {
        if (onlineModObserver) onlineModObserver.disconnect();
        onlineModItems = [];
        onlineModFingerprint = '';
        if (!window.MutationObserver) return;

        onlineModObserver = new MutationObserver(function () {
            publishOnlineModResults();
        });
        onlineModObserver.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true
        });
        publishOnlineModResults();
    }

    function getLampaComponent(name) {
        var registry = window.Lampa && Lampa.Component;
        if (!registry) return null;
        try {
            if (typeof registry.get === 'function') return registry.get(name) || null;
            if (registry.components && registry.components[name]) return registry.components[name];
        } catch (error) {
            console.warn('YKTPULSE: component lookup failed (' + name + ')', error);
        }
        return null;
    }

    function getModssComponent() {
        return getLampaComponent('modss_online');
    }

    function getAvailableVideoPlugins() {
        installManifestCapture();
        var manifestValue = window.Lampa && Lampa.Manifest && Lampa.Manifest.plugins;
        var manifestPlugins = pluginManifests.slice();
        (Array.isArray(manifestValue) ? manifestValue : (manifestValue && typeof manifestValue === 'object' ? [manifestValue] : []))
            .forEach(function (plugin) {
                if (plugin && manifestPlugins.indexOf(plugin) < 0) manifestPlugins.push(plugin);
            });
        var seenPlugins = {};
        var plugins = manifestPlugins.filter(function (plugin) {
            if (!plugin || (typeof plugin.onContextLauch !== 'function' && typeof plugin.onContextLaunch !== 'function')) return false;
            var key = String(plugin.component || plugin.name || plugin.title || '');
            if (key && seenPlugins[key]) return false;
            if (key) seenPlugins[key] = true;
            return true;
        });

        // MOD's and Online Mod are different components. Keep MOD's available only
        // when its component was really registered by its own extension.
        if (getModssComponent()) {
            plugins.unshift({
                name: "MOD's · Онлайн-источники",
                subtitle: 'Поиск через компонент modss_online',
                component: 'modss_online',
                __yktpulseModss: true
            });
        }
        return plugins;
    }

    function pluginVersionDate(plugin) {
        var name = String(plugin && (plugin.name || plugin.title) || '');
        var match = name.match(/(\d{2})\.(\d{2})\.(\d{4})/);
        return match ? Number(match[3] + match[2] + match[1]) : 0;
    }

    function getVideoPlugins() {
        var available = getAvailableVideoPlugins();
        var onlineMods = available.filter(function (plugin) {
            return /онлайн\s*мод|online\s*mod/i.test(String(plugin.name || plugin.title || ''));
        });
        if (onlineMods.length > 1) {
            var newest = onlineMods.slice().sort(function (a, b) {
                return pluginVersionDate(b) - pluginVersionDate(a);
            })[0];
            available = available.filter(function (plugin) {
                return onlineMods.indexOf(plugin) < 0 || plugin === newest;
            });
        }
        return available.map(function (plugin) {
            return {
                name: String(plugin.name || plugin.title || 'Видеоплагин'),
                subtitle: String(plugin.subtitle || plugin.description || '')
            };
        });
    }

    function containsPluginUrl(items, url) {
        return (Array.isArray(items) ? items : []).some(function (item) {
            if (typeof item === 'string') return item === url;
            return !!item && typeof item === 'object' &&
                (item.url === url || item.link === url || item.src === url);
        });
    }

    function getConfiguredPluginDiagnostics(loaded, errors) {
        var configured = window.__YKTPULSE_LAMPA_PLUGIN_CONFIG || [];
        var blocked = window.__YKTPULSE_LAMPA_BLOCKED_PLUGINS || [];
        var statuses = configured.map(function (plugin) {
            var state = containsPluginUrl(loaded, plugin.url) ? 'loaded' : (containsPluginUrl(errors, plugin.url) ? 'error' : 'pending');
            return { name: String(plugin.name || 'Дополнение'), url: plugin.url, status: state };
        });
        blocked.forEach(function (plugin) {
            statuses.push({ name: String(plugin.name || 'Blocked extension'), url: plugin.url, status: 'blocked', reason: String(plugin.reason || '') });
        });
        return statuses;
    }

    function getPluginDiagnostics() {
        var manager = window.Lampa && Lampa.Plugins || {};
        // Lampa plugin manager APIs differ between builds. Core get/add
        // methods confirm availability; diagnostics methods are optional.
        var ready = typeof manager.get === 'function' && typeof manager.add === 'function';
        var loaded = typeof manager.loaded === 'function' ? manager.loaded() : [];
        var errors = typeof manager.errors === 'function' ? manager.errors() : [];
        var pending = typeof manager.awaits === 'function' ? manager.awaits() : [];
        loaded = Array.isArray(loaded) ? loaded : [];
        errors = Array.isArray(errors) ? errors : [];
        pending = Array.isArray(pending) ? pending : [];
        var configuredPlugins = getConfiguredPluginDiagnostics(loaded, errors);
        return {
            managerReady: ready,
            loaded: loaded,
            errors: errors,
            pending: pending,
            configuredPlugins: configuredPlugins,
            configuredPending: configuredPlugins.filter(function (plugin) { return plugin.status === 'pending'; }).length
        };
    }

    var activityInitAttempted = false;

    function unwrapElement(value) {
        if (!value) return null;
        if (value.nodeType === 1) return value;
        if (value[0] && value[0].nodeType === 1) return value[0];
        if (typeof value.get === 'function') {
            var first = value.get(0);
            if (first && first.nodeType === 1) return first;
        }
        return null;
    }

    function getActivitySlides() {
        var activity = window.Lampa && Lampa.Activity;
        if (!activity || typeof activity.render !== 'function') return null;
        var rendered = unwrapElement(activity.render());
        if (rendered) {
            var slides = rendered.querySelector('.activitys__slides');
            if (slides) return { root: rendered, slides: slides };
        }
        var mounted = document.querySelector('.activitys');
        var mountedSlides = mounted && mounted.querySelector('.activitys__slides');
        return mountedSlides ? { root: mounted, slides: mountedSlides } : null;
    }

    function ensureActivityReady(forceInit) {
        var activity = window.Lampa && Lampa.Activity;
        if (!activity || typeof activity.init !== 'function' || typeof activity.render !== 'function') {
            throw new Error('Модуль Activity Lampa недоступен');
        }

        var state = getActivitySlides();
        if (!state || forceInit) {
            try {
                activity.init();
            } catch (error) {
                console.warn('YKTPULSE: Activity.init failed', error);
            }
            state = getActivitySlides();
        }

        if (!state || !state.slides) {
            throw new Error('Lampa не создала контейнер Activity для запуска источника');
        }

        var current = document.querySelector('.activitys');
        if (current && current !== state.root && current.parentNode) {
            current.parentNode.replaceChild(state.root, current);
        } else if (!state.root.isConnected) {
            (document.querySelector('#app') || document.body).appendChild(state.root);
        }

        return true;
    }

    function runtimeIsReady() {
        var activity = window.Lampa && Lampa.Activity;
        var player = window.Lampa && Lampa.Player;
        // Activity and Player objects can exist before startApp() has built
        // the Activity header. Activity.push() calls Head.title(), which
        // uses the header's internal jQuery node and crashes on .find()
        // when invoked too early. appready is the lifecycle signal that
        // the complete application UI has finished initialization.
        return !!(window.appready &&
            activity && typeof activity.init === 'function' &&
            typeof activity.render === 'function' &&
            player && typeof player.play === 'function');
    }

    function waitForRuntimeReady(timeoutMs) {
        return new Promise(function (resolve, reject) {
            var started = Date.now();
            var lastActivityError = null;
            var timer = setInterval(function () {
                // Wait for the actual runtime APIs, not appready or a visible
                // Activity DOM node. Those UI markers can be absent in a headless
                // iframe even when the plugin and player APIs are already usable.
                wrapPlayer();
                wrapSelect();

                if (runtimeIsReady()) {
                    try {
                        ensureActivityReady(false);
                        clearInterval(timer);
                        resolve(true);
                        return;
                    } catch (error) {
                        lastActivityError = error;
                    }
                }

                if (Date.now() - started >= timeoutMs) {
                    clearInterval(timer);
                    reject(new Error(lastActivityError
                        ? 'Не удалось подготовить экран источника: ' + String(lastActivityError.message || lastActivityError)
                        : 'Среда поиска не предоставила необходимые модули'));
                }
            }, 250);
        });
    }

    function waitForModssReady(timeoutMs) {
        return new Promise(function (resolve, reject) {
            var started = Date.now();
            var timer = setInterval(function () {
                wrapPlayer();
                wrapSelect();
                var activity = window.Lampa && Lampa.Activity;
                if (window.appready && getModssComponent() &&
                    activity && typeof activity.push === 'function' &&
                    window.Lampa.Player && typeof Lampa.Player.play === 'function') {
                    clearInterval(timer);
                    resolve(true);
                    return;
                }
                if (Date.now() - started >= timeoutMs) {
                    clearInterval(timer);
                    reject(new Error('Компонент дополнительного видеопоиска не зарегистрировался или среда ещё не готова'));
                }
            }, 250);
        });
    }

    function launchPlugin(index) {
        var available = getAvailableVideoPlugins();
        var onlineMods = available.filter(function (item) {
            return /онлайн\s*мод|online\s*mod/i.test(String(item.name || item.title || ''));
        });
        if (onlineMods.length > 1) {
            var newest = onlineMods.slice().sort(function (a, b) {
                return pluginVersionDate(b) - pluginVersionDate(a);
            })[0];
            available = available.filter(function (item) {
                return onlineMods.indexOf(item) < 0 || item === newest;
            });
        }
        var plugin = available[Number(index)];
        if (!plugin) {
            send('YKT_LAMPA_ERROR', { message: 'Выбранный источник больше не зарегистрирован. Обнови поиск.' });
            return;
        }
        if (launched) return;
        launched = true;
        send('YKT_LAMPA_PROGRESS', { stage: 'preparing', message: 'Подготавливаем поиск…' });

        var readyPromise = plugin.__yktpulseModss ? waitForModssReady(30000) : waitForRuntimeReady(30000);
        readyPromise.then(function () {
            try {
                if (!plugin.__yktpulseModss) ensureActivityReady(false);
                wrapPlayer();
                wrapSelect();
            } catch (activityError) {
                throw new Error('Не удалось подготовить экран поиска: ' + String(activityError && activityError.message || activityError));
            }

            function invokePlugin() {
                var activity = window.Lampa && Lampa.Activity;
                var displayTitle = card.title || card.name || title;
                var original = card.original_title || card.original_name || originalTitle || displayTitle;
                // Capernaum is indexed under its international spelling by some
                // Online Mod balancers; keep the Russian title as an alternate.
                var searchTitle = String(card.id) === '517814' ? 'Capharnaüm' : displayTitle;

                if (plugin.__yktpulseModss || plugin.component === 'modss_online') {
                    if (!activity || typeof activity.push !== 'function' || !getModssComponent()) {
                        throw new Error('Компонент дополнительного видеопоиска недоступен');
                    }
                    return activity.push({
                        url: '',
                        title: "MOD's · " + displayTitle,
                        component: 'modss_online',
                        search: searchTitle,
                        search_one: displayTitle,
                        search_two: original,
                        movie: card,
                        page: 1
                    });
                }

                // Online Mod's onContextLauch() first performs IP/host probes.
                // Those probes can stall indefinitely on restricted mobile networks.
                // The plugin has already registered its online_mod Activity component;
                // open that component directly and let its own search flow run without
                // the unrelated pre-flight IP checks.
                if (plugin.component === 'online_mod' && getLampaComponent('online_mod')) {
                    if (!activity || typeof activity.push !== 'function') {
                        throw new Error('Компонент Online Mod недоступен в текущей сессии');
                    }
                    return activity.push({
                        url: '',
                        title: String(plugin.name || 'Online Mod'),
                        component: 'online_mod',
                        search: searchTitle,
                        search_one: displayTitle,
                        search_two: original,
                        movie: card,
                        page: 1
                    });
                }

                var launch = plugin.onContextLauch || plugin.onContextLaunch;
                if (typeof launch !== 'function') throw new Error('У источника отсутствует функция запуска поиска');
                return launch.call(plugin, card);
            }

            function run(imdbId) {
                if (imdbId) card.imdb_id = imdbId;

                // Some extensions return a Promise from their context entry point.
                // Treat a rejected async launch exactly like a synchronous failure,
                // and retry once if the Activity container caused the known append error.
                watchOnlineModResults();
                Promise.resolve().then(function () {
                    return invokePlugin();
                }).then(function () {
                    console.info('YKTPULSE: source search launched', plugin.name);
                    send('YKT_LAMPA_PROGRESS', {
                        stage: 'searching',
                        message: 'Поиск выполняется. Ожидаем видеопоток…'
                    });
                }).catch(function (error) {
                    var appendFailure = /append/i.test(String(error && error.message || error));
                    if (appendFailure && !activityInitAttempted) {
                        activityInitAttempted = true;
                        try {
                            ensureActivityReady(true);
                            return Promise.resolve().then(function () {
                                return invokePlugin();
                            }).then(function () {
                                console.info('YKTPULSE: recovered Activity and retried source', plugin.name);
                                send('YKT_LAMPA_PROGRESS', {
                                    stage: 'searching',
                                    message: 'Поиск выполняется. Ожидаем видеопоток…'
                                });
                            });
                        } catch (retryError) {
                            error = retryError;
                        }
                    }
                    throw error;
                }).catch(function (error) {
                    launched = false;
                    send('YKT_LAMPA_ERROR', {
                        message: 'Не удалось запустить поиск в выбранном источнике.',
                        reason: String(error && (error.stack || error.message) || error).slice(0, 500)
                    });
                    console.error('YKTPULSE: source launch failed', plugin.name, error);
                });
            }

            if (!card.imdb_id && Lampa.TMDB && typeof Lampa.TMDB.external_imdb_id === 'function') {
                // Do not let a stalled TMDB IMDb lookup block the actual provider search.
                // On mobile networks the callback may never arrive; title/original-title
                // search still works, so continue without IMDb after a short grace period.
                var imdbLookupFinished = false;
                var imdbFallbackTimer = setTimeout(function () {
                    if (imdbLookupFinished) return;
                    imdbLookupFinished = true;
                    console.warn('YKTPULSE: IMDb lookup timed out; continuing by title');
                    run('');
                }, 4500);
                try {
                    Lampa.TMDB.external_imdb_id({ type: type, id: card.id }, function (imdbId) {
                        if (imdbLookupFinished) return;
                        imdbLookupFinished = true;
                        clearTimeout(imdbFallbackTimer);
                        run(imdbId);
                    });
                } catch (error) {
                    if (!imdbLookupFinished) {
                        imdbLookupFinished = true;
                        clearTimeout(imdbFallbackTimer);
                        console.warn('YKTPULSE: IMDb lookup failed; continuing by title', error);
                        run('');
                    }
                }
            } else run(card.imdb_id);
        }).catch(function (error) {
            launched = false;
            var diagnostics = {
                appReady: !!window.appready,
                activityReady: !!document.querySelector('.activitys__slides'),
                playerReady: !!(window.Lampa && Lampa.Player && typeof Lampa.Player.play === 'function'),
                activityModule: !!(window.Lampa && Lampa.Activity),
                elapsedMs: Date.now() - startedAt
            };
            send('YKT_LAMPA_ERROR', {
                message: 'Не удалось подготовить поиск. Попробуй ещё раз.',
                reason: String(error && error.message || error),
                diagnostics: diagnostics
            });
        });
    }

    window.addEventListener('message', function (event) {
        if (event.origin !== 'https://yktpulse.github.io' || event.source !== window.parent) return;
        var message = event.data;
        if (!message || !message.yktpulse) return;
        if (message.type === 'YKT_LAMPA_LAUNCH') launchPlugin(message.payload && message.payload.index);
        if (message.type === 'YKT_LAMPA_SELECT_CHOICE') {
            var index = Number(message.payload && message.payload.index);
            if (Number.isInteger(index) && choiceMode === 'online' && onlineModItems[index]) {
                var item = onlineModItems[index];
                // Keep observing: Online Mod may replace this list with a
                // second-stage list (voice, quality or episode) after selection.
                choiceMode = 'select';
                var jq = window.jQuery || window.$;
                if (jq) jq(item).trigger('hover:enter');
                else {
                    var event = document.createEvent('Event');
                    event.initEvent('hover:enter', true, true);
                    item.dispatchEvent(event);
                }
            } else if (Number.isInteger(index) && Lampa.Select && typeof Lampa.Select.render === 'function') {
                var rows = Lampa.Select.render().find('.selector');
                var target = rows.eq(index);
                if (target.length) target.trigger('hover:enter');
            }
        }
        if (message.type === 'YKT_LAMPA_RESET') {
            launched = false;
            if (onlineModObserver) onlineModObserver.disconnect();
            onlineModObserver = null;
            onlineModItems = [];
            onlineModFingerprint = '';
            choiceMode = 'select';
            if (Lampa.Select && typeof Lampa.Select.closeAll === 'function') Lampa.Select.closeAll();
        }
    });

    var startedAt = Date.now();

    function announce() {
        if (readySent) return true;
        if (!window.Lampa) return false;

        wrapPlayer();

        var plugins = getVideoPlugins();
        var diagnostic = getPluginDiagnostics();
        var elapsed = Date.now() - startedAt;
        // The plugin manager may exist before Lampa finishes booting. Activity.push()
        // requires Activity.init() to have populated the internal slides container.
        // appready is set only after startApp() initializes Activity and core modules.
        // Report plugin-manager state even when the embedded shell's app-ready
        // flag is delayed. Actual playback still checks Activity readiness.
        if (!diagnostic.managerReady) return false;
        var configuredSettled = diagnostic.configuredPending === 0;
        var settled = configuredSettled && diagnostic.pending.length > 0 && diagnostic.loaded.length + diagnostic.errors.length >= diagnostic.pending.length;
        var emptyQueueStable = diagnostic.pending.length === 0 && configuredSettled && elapsed >= 3500;
        var appReady = !!window.appready;
        // Do not hold the whole search hostage to one slow extension. Once the
        // Lampa app is ready, allow a short grace period for providers to register,
        // then report their individual loaded/error/pending states to YKTPULSE.
        var appReadyGraceElapsed = appReady && elapsed >= 9000;
        var timedOut = elapsed >= 25000;

        if (!settled && !emptyQueueStable && !appReadyGraceElapsed && !timedOut) return false;

        var manifestPlugins = window.Lampa && Lampa.Manifest && Array.isArray(Lampa.Manifest.plugins)
            ? Lampa.Manifest.plugins : [];
        readySent = true;
        send('YKT_LAMPA_READY', {
            plugins: plugins,
            loaded: diagnostic.loaded,
            errors: diagnostic.errors,
            pending: diagnostic.pending.length,
            managerReady: diagnostic.managerReady,
            appReady: appReady,
            manifestPluginCount: manifestPlugins.length,
            manifestPluginNames: manifestPlugins.map(function (plugin) {
                return String(plugin && (plugin.name || plugin.title) || 'Дополнение');
            }).slice(0, 20),
            configuredPlugins: diagnostic.configuredPlugins,
            playerBridge: playerWrapped,
            timedOut: timedOut,
            elapsedMs: elapsed,
            pluginNames: plugins.map(function (plugin) { return plugin.name; })
        });
        return true;
    }

    var attempts = 0;
    var timer = setInterval(function () {
        attempts++;
        if (announce() || attempts >= 60) {
            clearInterval(timer);
            if (attempts >= 60 && !readySent) {
                var pluginManager = window.Lampa && Lampa.Plugins;
                var activityModule = window.Lampa && Lampa.Activity;
                send('YKT_LAMPA_ERROR', {
                    message: 'Не удалось получить состояние видеоплагинов Lampa.',
                    diagnostics: {
                        appready: !!window.appready,
                        activityReady: !!document.querySelector('.activitys__slides'),
                        lampaPresent: !!window.Lampa,
                        pluginsPresent: !!pluginManager,
                        pluginGet: !!(pluginManager && typeof pluginManager.get === 'function'),
                        pluginAdd: !!(pluginManager && typeof pluginManager.add === 'function'),
                        pluginLoaded: !!(pluginManager && typeof pluginManager.loaded === 'function'),
                        pluginAwaits: !!(pluginManager && typeof pluginManager.awaits === 'function'),
                        activityPresent: !!activityModule,
                        manifestPresent: !!(window.Lampa && Lampa.Manifest),
                        elapsedMs: Date.now() - startedAt
                    }
                });
            }
        }
    }, 500);
})();
