(function () {
    'use strict';

    var params = new URLSearchParams(window.location.search);
    var tmdb = params.get('tmdb');
    var type = params.get('type') === 'tv' ? 'tv' : 'movie';

    if (!tmdb || !/^\\d+$/.test(tmdb)) return;

    var title = params.get('title') || '';
    var year = params.get('year') || '';
    var card = {
        id: Number(tmdb),
        source: 'tmdb'
    };

    if (type === 'tv') {
        card.name = title;
        card.original_name = title;
        if (year) card.first_air_date = year + '-01-01';
    } else {
        card.title = title;
        card.original_title = title;
        if (year) card.release_date = year + '-01-01';
    }

    var season = Number(params.get('season'));
    var episode = Number(params.get('episode'));
    if (type === 'tv' && Number.isInteger(season) && season > 0) {
        card.episode_season = season;
    }
    if (type === 'tv' && Number.isInteger(episode) && episode > 0) {
        card.episode_number = episode;
    }

    var opened = false;
    function openCard() {
        if (opened || !window.Lampa || !Lampa.Router || typeof Lampa.Router.call !== 'function') return false;
        opened = true;
        try {
            Lampa.Router.call('full', card);
            if (window.console) console.info('YKTPULSE: opened TMDB card', card);
            return true;
        } catch (error) {
            opened = false;
            if (window.console) console.error('YKTPULSE: could not open TMDB card', error);
            return false;
        }
    }

    if (window.appready && openCard()) return;

    if (window.Lampa && Lampa.Listener && typeof Lampa.Listener.follow === 'function') {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') openCard();
        });
    }

    var attempts = 0;
    var timer = setInterval(function () {
        attempts++;
        if (openCard() || attempts >= 100) clearInterval(timer);
    }, 100);
})();
