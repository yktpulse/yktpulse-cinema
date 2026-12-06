#!/usr/bin/env python3
"""Build a Russian-first film/TV catalogue from Wikidata and TVmaze."""
import datetime, html, json, os, re, time, urllib.parse, urllib.request, urllib.error, gzip, csv, io

UA = "YKTPULSE-Cinema/5.0 (Russian catalogue; https://github.com/yktpulse/yktpulse.github.io)"
WDQS = "https://query.wikidata.org/sparql"
WIKI = "https://ru.wikipedia.org/w/api.php"
TVMAZE = "https://api.tvmaze.com"

def fetch_json(url, timeout=100, attempts=4, accept="application/sparql-results+json, application/json"):
    error = None
    for attempt in range(attempts):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, urllib.error.HTTPError) as exc:
            error = exc
            code = getattr(exc, "code", 0)
            if code and code not in (408, 425, 429, 500, 502, 503, 504):
                raise
            delay = min(45, 8 * (attempt + 1))
            print(f"Источник временно недоступен ({exc}); повтор через {delay} сек.", flush=True)
            time.sleep(delay)
    raise RuntimeError(f"Источник не ответил после повторных попыток: {error}")

def sparql(query):
    url = WDQS + "?" + urllib.parse.urlencode({"query": query, "format": "json"})
    return fetch_json(url, timeout=150).get("results", {}).get("bindings", [])

def val(row, key):
    return row.get(key, {}).get("value", "")

def split_values(s):
    return [x for x in (s or "").split("|||") if x]

def build_query(class_id, limit):
    # Separate aggregates avoid a huge actor x director x genre join.
    return f'''
    PREFIX wd: <http://www.wikidata.org/entity/>
    PREFIX wdt: <http://www.wikidata.org/prop/direct/>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
    PREFIX schema: <http://schema.org/>
    SELECT ?item ?title ?description ?date ?poster ?imdb_id ?directors ?actors ?genres
    WHERE {{
      {{
        SELECT ?item ?title WHERE {{
          ?item wdt:P31 wd:{class_id}; rdfs:label ?title.
          FILTER(LANG(?title)="ru")
        }}
        ORDER BY ?title
        LIMIT {limit}
      }}
      OPTIONAL {{ ?item schema:description ?description. FILTER(LANG(?description)="ru") }}
      OPTIONAL {{ ?item wdt:P577 ?date. }}
      OPTIONAL {{ ?item wdt:P18 ?poster. }}
      OPTIONAL {{ ?item wdt:P345 ?imdb_id. }}
      OPTIONAL {{
        SELECT ?item (GROUP_CONCAT(DISTINCT ?personLabel; separator="|||") AS ?directors)
        WHERE {{ ?item wdt:P57 ?person. ?person rdfs:label ?personLabel. FILTER(LANG(?personLabel)="ru") }}
        GROUP BY ?item
      }}
      OPTIONAL {{
        SELECT ?item (GROUP_CONCAT(DISTINCT ?personLabel; separator="|||") AS ?actors)
        WHERE {{ ?item wdt:P161 ?person. ?person rdfs:label ?personLabel. FILTER(LANG(?personLabel)="ru") }}
        GROUP BY ?item
      }}
      OPTIONAL {{
        SELECT ?item (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|||") AS ?genres)
        WHERE {{ ?item wdt:P136 ?genre. ?genre rdfs:label ?genreLabel. FILTER(LANG(?genreLabel)="ru") }}
        GROUP BY ?item
      }}
    }}
    '''

def fetch_wikidata(class_id, kind, limit):
    rows = sparql(build_query(class_id, limit))
    items = {}
    for r in rows:
        qid = val(r, "item").rsplit("/", 1)[-1]
        date = val(r, "date")
        year = date[1:5] if date.startswith("+") else date[:4]
        poster_file = val(r, "poster")
        poster = ("https://commons.wikimedia.org/wiki/Special:FilePath/" +
                  urllib.parse.quote(poster_file.replace(" ", "_")) + "?width=600") if poster_file else ""
        items[qid] = {
            "id": qid, "source": "Wikidata", "media_type": kind,
            "title": val(r, "title"), "overview": html.unescape(val(r, "description")),
            "poster": poster, "year": year, "genres": split_values(val(r, "genres")),
            "rating": None, "directors": split_values(val(r, "directors")),
            "cast": split_values(val(r, "actors")), "imdb_id": val(r, "imdb_id"),
            "url": "https://www.wikidata.org/wiki/" + qid
        }
    return list(items.values())

def enrich_from_ru_wikipedia(items):
    for start in range(0, len(items), 35):
        batch = items[start:start+35]
        params = {"action":"query","format":"json","formatversion":"2",
                  "prop":"extracts|pageimages|info","explaintext":"1","exintro":"1",
                  "exchars":"1400","piprop":"thumbnail","pilicense":"free",
                  "pithumbsize":"600","inprop":"url","titles":"|".join(x["title"] for x in batch)}
        try:
            data = fetch_json(WIKI + "?" + urllib.parse.urlencode(params), timeout=80)
            pages = data.get("query", {}).get("pages", [])
            by_title = {p.get("title","").casefold():p for p in pages}
            for item in batch:
                page = by_title.get(item["title"].casefold())
                if not page or page.get("missing"): continue
                extract = re.sub(r"\s+", " ", html.unescape(page.get("extract",""))).strip()
                if len(extract) > len(item.get("overview","")): item["overview"] = extract
                if not item.get("poster"): item["poster"] = (page.get("thumbnail") or {}).get("source","")
                item["wiki_url"] = page.get("fullurl","")
        except Exception as exc:
            print("Русская Википедия пропустила партию:", exc, flush=True)
        time.sleep(1)
    return items

def tvmaze_series():
    output = []
    for page in range(2):
        try: shows = fetch_json(f"{TVMAZE}/shows?page={page}", timeout=90)
        except Exception as exc:
            print("TVmaze сейчас недоступен:", exc, flush=True); break
        for s in shows:
            if not s.get("name"): continue
            image = s.get("image") or {}
            summary = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s.get("summary") or ""))).strip()
            output.append({
                "id":str(s.get("id")), "source":"TVmaze", "media_type":"tv",
                "title":s.get("name"), "overview":summary,
                "poster":image.get("original") or image.get("medium") or "",
                "year":(s.get("premiered") or "")[:4], "genres":s.get("genres") or [],
                "rating":(s.get("rating") or {}).get("average"),
                "directors":[], "cast":[], "imdb_id":(s.get("externals") or {}).get("imdb") or "",
                "url":s.get("url") or "https://www.tvmaze.com/"
            })
        time.sleep(1)
    return output[:160]

def enrich_imdb_ratings(items):
    wanted = {str(x.get("imdb_id","")).strip() for x in items if str(x.get("imdb_id","")).startswith("tt")}
    if not wanted:
        return items
    url = "https://datasets.imdbws.com/title.ratings.tsv.gz"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            compressed = response.read()
        with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
            reader = csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8"), delimiter="\\t")
            ratings = {}
            for row in reader:
                tid = row.get("tconst")
                if tid in wanted:
                    try: ratings[tid] = float(row.get("averageRating", ""))
                    except (TypeError, ValueError): pass
        for item in items:
            score = ratings.get(str(item.get("imdb_id","")).strip())
            if score is not None:
                item["rating"] = score
                item["rating_source"] = "IMDb"
    except Exception as exc:
        print("Рейтинги IMDb сейчас недоступны; сохраняем оценки TVmaze, если они есть:", exc, flush=True)
    return items

def main():
    movies = fetch_wikidata("Q11424", "movie", 220)
    series = fetch_wikidata("Q5398426", "tv", 180)
    print(f"Wikidata: {len(movies)} фильмов, {len(series)} сериалов", flush=True)
    movies = enrich_from_ru_wikipedia(movies)
    series = enrich_from_ru_wikipedia(series)
    tvmaze = tvmaze_series()
    by_imdb = {str(x.get("imdb_id")).strip():x for x in tvmaze if x.get("imdb_id")}
    for item in series:
        match = by_imdb.get(str(item.get("imdb_id")).strip())
        if match:
            item["rating"] = match.get("rating")
            if not item.get("poster"): item["poster"] = match.get("poster","")
            if not item.get("overview"): item["overview"] = match.get("overview","")
            item["tvmaze_id"] = match.get("id")
    movies = [x for x in movies if x.get("year") and (x.get("poster") or x.get("overview") or x.get("cast") or x.get("directors"))]
    series = [x for x in series if x.get("title") and x["title"].casefold() != "телесериал" and (x.get("poster") or x.get("overview") or x.get("cast"))]
    movies.sort(key=lambda x:(bool(x.get("poster")),bool(x.get("overview")),bool(x.get("cast"))), reverse=True)
    series.sort(key=lambda x:(bool(x.get("poster")),bool(x.get("rating")),bool(x.get("overview"))), reverse=True)
    movies = enrich_imdb_ratings(movies)\n    series = enrich_imdb_ratings(series)\n    recommendations = movies[:18] + series[:18]
    data = {"updated_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "language":"ru","region":"RU","movies":movies[:180],"series":series[:180],
            "recommendations":recommendations[:36],
            "sources":["Wikidata","Русская Википедия","IMDb ratings dataset","TVmaze"],
            "notice":"Рейтинг показывается только там, где он опубликован источником. Состав и съёмочная группа могут быть неполными."}
    os.makedirs("data",exist_ok=True)
    with open("data/catalog.json","w",encoding="utf-8") as f: json.dump(data,f,ensure_ascii=False,indent=2)
    print(f"Готово: {len(data['movies'])} фильмов, {len(data['series'])} сериалов; рекомендаций: {len(recommendations)}",flush=True)

if __name__ == "__main__": main()
