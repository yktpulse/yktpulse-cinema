#!/usr/bin/env python3
"""Build YKTPULSE Cinema catalog from free public APIs (Russian Wikipedia + TVmaze)."""
import datetime, html, json, os, re, time, urllib.error, urllib.parse, urllib.request

UA = 'YKTPULSE-Cinema/4.1 (public catalogue; https://github.com/yktpulse/yktpulse-cinema)'
MIN_REQUEST_INTERVAL = 65  # public API may limit GitHub-hosted runners to about one request per minute
_last_request_at = 0.0
WIKI_API = 'https://ru.wikipedia.org/w/api.php'


def get_json(url, timeout=60, attempts=4):
    """Fetch JSON slowly, with retries for public API outages and rate limits."""
    global _last_request_at
    last_error = None
    for attempt in range(attempts):
        wait_for = MIN_REQUEST_INTERVAL - (time.monotonic() - _last_request_at)
        if wait_for > 0:
            print(f'Пауза перед запросом к открытому источнику: {int(wait_for)} сек.', flush=True)
            time.sleep(wait_for)
        _last_request_at = time.monotonic()
        req = urllib.request.Request(url, headers={
            'User-Agent': UA,
            'Accept': 'application/json',
        })
        try:
            with urllib.request.urlopen(req, timeout=timeout) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            last_error = exc
            # Respect Retry-After when a provider explicitly supplies it.
            retry_after = exc.headers.get('Retry-After')
            try:
                delay = max(65, int(retry_after)) if retry_after else (70 if exc.code == 429 else min(60, 10 * (attempt + 1)))
            except ValueError:
                delay = min(60, 4 * (attempt + 1))
            if exc.code not in (408, 425, 429, 500, 502, 503, 504):
                raise
            print(f'Временная ошибка HTTP {exc.code}; повтор через {delay} сек. ({attempt + 1}/{attempts})', flush=True)
            time.sleep(delay)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_error = exc
            delay = min(60, 10 * (attempt + 1))
            print(f'Источник временно недоступен: {exc}; повтор через {delay} сек.', flush=True)
            time.sleep(delay)
    raise RuntimeError(f'Не удалось получить данные после {attempts} попыток: {last_error}')


def wiki_search(query, limit=90):
    params = {
        'action': 'query', 'format': 'json', 'formatversion': '2',
        'list': 'search', 'srnamespace': '0', 'srlimit': str(limit),
        'srprop': 'snippet|titlesnippet', 'srsearch': query,
    }
    data = get_json(WIKI_API + '?' + urllib.parse.urlencode(params))
    return data.get('query', {}).get('search', [])


def wikipedia_items(kind, queries, limit=180):
    found = {}
    for query in queries:
        try:
            rows = wiki_search(query, 70)
        except Exception as exc:
            print(f'Поиск Википедии «{query}» не удался: {exc}', flush=True)
            continue
        for row in rows:
            title = row.get('title', '').strip()
            pageid = row.get('pageid')
            if not title or not pageid or title in found:
                continue
            found[title] = {
                'id': str(pageid), 'source': 'Русская Википедия',
                'media_type': kind, 'title': title, 'overview': '',
                'poster': '', 'year': '', 'genres': [], 'rating': None,
                'url': 'https://ru.wikipedia.org/wiki/' + urllib.parse.quote(title.replace(' ', '_')),
            }
            if len(found) >= limit:
                break
        time.sleep(0.5)
        if len(found) >= limit:
            break
    return list(found.values())


def enrich_wikipedia(items):
    # Fetch extracts and free-use thumbnails from the Russian Wikipedia API.
    for start in range(0, len(items), 20):
        batch = items[start:start + 20]
        params = {
            'action': 'query', 'format': 'json', 'formatversion': '2',
            'prop': 'extracts|pageimages|info', 'explaintext': '1',
            'exintro': '1', 'exchars': '950', 'piprop': 'thumbnail',
            'pilicense': 'free', 'pithumbsize': '500', 'inprop': 'url',
            'pageids': '|'.join(x['id'] for x in batch),
        }
        try:
            pages = get_json(WIKI_API + '?' + urllib.parse.urlencode(params)).get('query', {}).get('pages', [])
        except Exception as exc:
            print(f'Не удалось дополнить описания/изображения Википедии: {exc}', flush=True)
            continue
        by_id = {str(x['id']): x for x in batch}
        for page in pages:
            item = by_id.get(str(page.get('pageid')))
            if not item or page.get('missing'):
                continue
            item['title'] = page.get('title') or item['title']
            item['overview'] = re.sub(r'\s+', ' ', html.unescape(page.get('extract', ''))).strip()
            item['poster'] = (page.get('thumbnail') or {}).get('source', '')
            item['url'] = page.get('fullurl') or item['url']
        time.sleep(0.5)
    return items


def tvmaze():
    out = []
    # TVmaze public API; if it is temporarily unavailable, Wikipedia series remain available.
    for page in range(2):
        try:
            batch = get_json(f'https://api.tvmaze.com/shows?page={page}')
        except Exception as exc:
            print(f'TVmaze временно недоступен: {exc}', flush=True)
            break
        for show in batch:
            image = show.get('image') or {}
            poster = image.get('original') or image.get('medium') or ''
            if not poster:
                continue
            summary = re.sub(r'<[^>]+>', ' ', show.get('summary') or '')
            summary = re.sub(r'\s+', ' ', html.unescape(summary)).strip()
            out.append({
                'id': str(show.get('id')), 'source': 'TVmaze', 'media_type': 'tv',
                'title': show.get('name') or 'Без названия', 'overview': summary,
                'poster': poster, 'year': (show.get('premiered') or '')[:4],
                'genres': show.get('genres') or [],
                'rating': (show.get('rating') or {}).get('average'),
                'url': show.get('url') or 'https://www.tvmaze.com/',
            })
        time.sleep(0.5)
    return out[:120]


def main():
    movie_queries = ['фильм художественный кино', 'советский фильм', 'российский фильм', 'мультфильм']
    series_queries = ['телесериал', 'российский телесериал', 'советский телесериал']

    movies = wikipedia_items('movie', movie_queries, 160)
    series_wiki = wikipedia_items('tv', series_queries, 100)
    if movies:
        movies = enrich_wikipedia(movies)
    if series_wiki:
        series_wiki = enrich_wikipedia(series_wiki)

    series = series_wiki + tvmaze()
    seen = set()
    unique_series = []
    for item in series:
        key = item.get('title', '').casefold()
        if key and key not in seen:
            seen.add(key)
            unique_series.append(item)
    series = unique_series[:220]

    # Keep useful records first; recommendations are a discovery mix, not a quality ranking.
    combined = [x for x in movies + series if x.get('title') and (x.get('overview') or x.get('poster'))]
    combined.sort(key=lambda x: (bool(x.get('poster')), bool(x.get('overview')), x.get('year') or ''), reverse=True)
    data = {
        'updated_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'region': 'RU', 'language': 'ru',
        'movies': movies, 'series': series,
        'recommendations': combined[:36],
        'sources': ['Русская Википедия', 'TVmaze'],
    }
    os.makedirs('data', exist_ok=True)
    with open('data/catalog.json', 'w', encoding='utf-8') as file:
        json.dump(data, file, ensure_ascii=False, indent=2)
    print(f'Каталог сформирован: {len(movies)} фильмов, {len(series)} сериалов, {len(data["recommendations"])} рекомендаций.', flush=True)


if __name__ == '__main__':
    main()
