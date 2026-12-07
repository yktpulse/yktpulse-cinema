#!/usr/bin/env python3
"""Build a Russian-first catalogue with locally cached posters from public sources."""
import csv, datetime, gzip, html, io, json, os, re, shutil, time, hashlib, urllib.parse, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed
from email.utils import parsedate_to_datetime

UA="YKTPULSE-Cinema/5.2 (https://yktpulse.github.io; Russian catalogue)"
WIKI="https://ru.wikipedia.org/w/api.php"
WD="https://www.wikidata.org/w/api.php"
TVMAZE="https://api.tvmaze.com"

def get_json(url,timeout=80,attempts=5):
    last=None
    for attempt in range(attempts):
        req=urllib.request.Request(url,headers={"User-Agent":UA,"Accept":"application/json"})
        try:
            with urllib.request.urlopen(req,timeout=timeout) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            last=exc
            if exc.code not in (408,425,429,500,502,503,504): raise
            retry=exc.headers.get("Retry-After")
            delay=None
            if retry:
                try:
                    delay=max(1,int(retry))
                except ValueError:
                    try:
                        retry_at=parsedate_to_datetime(retry)
                        if retry_at.tzinfo is None:
                            retry_at=retry_at.replace(tzinfo=datetime.timezone.utc)
                        delay=max(1,int((retry_at-datetime.datetime.now(datetime.timezone.utc)).total_seconds()))
                    except (TypeError,ValueError,OverflowError):
                        delay=None
            if delay is None:
                delay=min(90,5*(2**attempt))
            print(f"API temporary error {exc.code}; retry in {delay}s",flush=True)
            time.sleep(delay)
        except (urllib.error.URLError,TimeoutError) as exc:
            last=exc;delay=min(60,4*(2**attempt))
            print(f"API connection error; retry in {delay}s: {exc}",flush=True);time.sleep(delay)
    raise RuntimeError(f"API unavailable after retries: {last}")

def wiki_pages(items):
    result={}
    for start in range(0,len(items),45):
        batch=items[start:start+45]
        params={"action":"query","format":"json","formatversion":"2",
                "prop":"pageprops|extracts|pageimages|info","ppprop":"wikibase_item",
                "explaintext":"1","exintro":"1","exchars":"1500","piprop":"thumbnail",
                "pilicense":"free","pithumbsize":"600","inprop":"url",
                "pageids":"|".join(str(x["id"]) for x in batch)}
        try:
            data=get_json(WIKI+"?"+urllib.parse.urlencode(params))
            for p in data.get("query",{}).get("pages",[]):
                result[str(p.get("pageid"))]=p
        except Exception as exc:
            print("Wikipedia batch skipped:",exc,flush=True)
        time.sleep(0.7)
    return result

def wd_entities(qids):
    output={}
    qids=list(dict.fromkeys(q for q in qids if q and re.fullmatch(r"Q\d+",q)))
    for start in range(0,len(qids),40):
        ids=qids[start:start+40]
        params={"action":"wbgetentities","format":"json","ids":"|".join(ids),
                "props":"labels|descriptions|claims","languages":"ru|en"}
        try:
            data=get_json(WD+"?"+urllib.parse.urlencode(params))
            output.update(data.get("entities",{}))
        except Exception as exc:
            print("Wikidata batch skipped:",exc,flush=True)
        time.sleep(0.5)
    return output

def claim_values(entity,prop):
    values=[]
    for statement in (entity.get("claims") or {}).get(prop,[]):
        dv=(statement.get("mainsnak") or {}).get("datavalue") or {}
        value=dv.get("value")
        if isinstance(value,dict):
            if "id" in value: values.append(value["id"])
            elif "time" in value: values.append(value["time"])
        elif value: values.append(value)
    return values

def label(entity):
    labels=entity.get("labels") or {}
    return (labels.get("ru") or labels.get("en") or {}).get("value","")

def make_item(seed,page,entity,people):
    qid=(page.get("pageprops") or {}).get("wikibase_item","")
    claims=entity.get("claims") or {}
    title=page.get("title") or seed.get("title","")
    extract=re.sub(r"\s+"," ",html.unescape(page.get("extract") or seed.get("overview") or "")).strip()
    image=claim_values(entity,"P18")
    poster=""
    if image and isinstance(image[0],str):
        poster="https://commons.wikimedia.org/wiki/Special:FilePath/"+urllib.parse.quote(image[0].replace(" ","_"))+"?width=600"
    if not poster:
        poster=(page.get("thumbnail") or {}).get("source","")
    date=claim_values(entity,"P577")
    year=date[0][1:5] if date and isinstance(date[0],str) and len(date[0])>5 else seed.get("year","")
    def names(prop):
        limit={"P57":4,"P161":8,"P136":4}.get(prop,8)
        return [label(people.get(pid,{})) for pid in claim_values(entity,prop)[:limit] if label(people.get(pid,{}))]
    genres=names("P136")
    imdb=claim_values(entity,"P345")
    return {
        "id":qid or str(seed["id"]),"source":"Wikidata" if qid else "Русская Википедия",
        "media_type":seed.get("media_type","movie"),"title":title,"overview":extract,
        "poster":poster,"year":year,"genres":genres,"rating":None,
        "directors":names("P57"),"cast":names("P161"),
        "imdb_id":imdb[0] if imdb else "",
        "url":page.get("fullurl") or seed.get("url",""),
        "category_hint":seed.get("category_hint","")
    }

def discover_animation_seeds():
    """Add animation and anime titles from public Russian Wikipedia categories."""
    categories = [
        ("Категория:Мультфильмы", "movie"),
        ("Категория:Анимационные фильмы", "movie"),
        ("Категория:Аниме-фильмы", "movie"),
        ("Категория:Мультсериалы", "tv"),
        ("Категория:Анимационные телесериалы", "tv"),
        ("Категория:Аниме-сериалы", "tv"),
    ]
    found = []
    seen = set()
    for category, media_type in categories:
        params = {
            "action": "query", "format": "json", "formatversion": "2",
            "list": "categorymembers", "cmtitle": category,
            "cmtype": "page", "cmnamespace": "0", "cmlimit": "100",
        }
        try:
            data = get_json(WIKI + "?" + urllib.parse.urlencode(params), attempts=3)
            members = data.get("query", {}).get("categorymembers", [])
            for page in members:
                page_id = str(page.get("pageid", ""))
                title = page.get("title", "").strip()
                if not page_id or not title or page_id in seen:
                    continue
                seen.add(page_id)
                found.append({
                    "id": page_id, "source": "Русская Википедия",
                    "media_type": media_type, "title": title,
                    "overview": "", "poster": "", "year": "",
                    "genres": [], "rating": None,
                    "url": "https://ru.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")),
                    "category_hint": "animation",
                })
            print(f"Категория {category}: найдено {len(members)} страниц", flush=True)
        except Exception as exc:
            print(f"Категория {category} временно недоступна: {exc}", flush=True)
        time.sleep(0.5)
    print(f"Дополнительно найдено страниц анимации: {len(found)}", flush=True)
    return found


def is_movie(x):
    title=x["title"].casefold()
    text=x.get("overview","")+" "+title
    if any(w in title for w in ("художественный фильм","игровое кино","кинематограф","актёр","режиссёр","кинотеатр")): return False
    if x.get("category_hint")=="animation" and re.search(r"мультфильм|анимационн|аниме",text,re.I):
        return True
    return bool(re.search(r"\bфильм\b|фильм[а-яё]*|мультфильм|анимационн.{0,30}фильм|аниме[- ]фильм",text,re.I) or "(фильм" in title)

def is_series(x):
    title=x["title"].casefold()
    if title in ("телесериал","телесериалы","телевизионный сериал") or title.startswith(("список персонажей","список серий","список эпизодов")): return False
    return bool(re.search(r"телесериал|телесериала|сериал|мультсериал|анимационн.{0,30}сериал|аниме[- ]сериал",x.get("overview","")+" "+title,re.I) or "телесериал" in title or x.get("category_hint")=="animation" and re.search(r"мультсериал|анимационн|аниме",x.get("overview","")+" "+title,re.I))

def enrich_imdb(items):
    wanted={x.get("imdb_id") for x in items if str(x.get("imdb_id","")).startswith("tt")}
    if not wanted:return items
    try:
        cache_dir=os.path.join(os.path.expanduser("~"),".cache","yktpulse")
        os.makedirs(cache_dir,exist_ok=True)
        cache_file=os.path.join(cache_dir,"title-ratings.tsv.gz")
        if not os.path.isfile(cache_file) or os.path.getsize(cache_file)==0:
            req=urllib.request.Request("https://datasets.imdbws.com/title.ratings.tsv.gz",headers={"User-Agent":UA})
            tmp=cache_file+".tmp"
            with urllib.request.urlopen(req,timeout=180) as response, open(tmp,"wb") as target:
                shutil.copyfileobj(response,target)
            os.replace(tmp,cache_file)
        with gzip.open(cache_file,"rt",encoding="utf-8",newline="") as gz:
            reader=csv.DictReader(gz,delimiter="\t")
            ratings={row["tconst"]:float(row["averageRating"]) for row in reader if row.get("tconst") in wanted}
        for item in items:
            score=ratings.get(item.get("imdb_id"))
            if score is not None:item["rating"]=score;item["rating_source"]="IMDb"
    except Exception as exc: print("IMDb ratings unavailable:",exc,flush=True)
    return items

def enrich_tvmaze(series):
    by_imdb={}
    for page in range(2):
        try:
            for show in get_json(f"{TVMAZE}/shows?page={page}",timeout=90):
                imdb=(show.get("externals") or {}).get("imdb")
                if imdb:by_imdb[imdb]=show
        except Exception as exc:print("TVmaze unavailable:",exc,flush=True)
    for item in series:
        show=by_imdb.get(item.get("imdb_id"))
        if show:
            item["tvmaze_id"]=show.get("id")
            if item.get("rating") is None:item["rating"]=(show.get("rating") or {}).get("average")
            if not item.get("poster"):
                image=show.get("image") or {};item["poster"]=image.get("original") or image.get("medium") or ""
    return series


def cache_catalogue_posters(items):
    """Store remote catalogue posters in the site repository to avoid hotlink failures."""
    folder=os.path.join("assets","posters")
    os.makedirs(folder,exist_ok=True)
    def cache(item):
        remote=item.get("poster","")
        if not remote.startswith("https://"):
            return False
        try:
            req=urllib.request.Request(remote,headers={"User-Agent":UA,"Accept":"image/avif,image/webp,image/png,image/jpeg,*/*"})
            with urllib.request.urlopen(req,timeout=18) as response:
                content_type=response.headers.get("Content-Type","").split(";")[0].lower()
                data=response.read(2_000_001)
            if not content_type.startswith("image/") or len(data)>2_000_000:
                return False
            ext={"image/jpeg":".jpg","image/png":".png","image/webp":".webp","image/gif":".gif","image/avif":".avif"}.get(content_type)
            if not ext:
                return False
            name=hashlib.sha256(remote.encode("utf-8")).hexdigest()[:24]+ext
            path=os.path.join(folder,name)
            if not os.path.isfile(path):
                with open(path,"wb") as f:f.write(data)
            item["poster"]="./assets/posters/"+name
            return True
        except Exception as exc:
            print("Poster cache warning:",item.get("title",""),str(exc),flush=True)
            return False
    count=0
    with ThreadPoolExecutor(max_workers=10) as pool:
        jobs=[pool.submit(cache,item) for item in items if item.get("poster","").startswith("https://")]
        for job in as_completed(jobs):
            count+=bool(job.result())
    print(f"Локально сохранено постеров: {count}/{len(jobs)}",flush=True)
    return items

def main():
    with open("data/seed.json",encoding="utf-8") as f: old=json.load(f)
    seeds=[]
    for kind in ("movies","series"):
        for x in old.get(kind,[]):
            if x.get("source")=="Русская Википедия" and x.get("id"):
                seeds.append(dict(x))
    seeds.extend(discover_animation_seeds())
    deduped = {}
    for item in seeds:
        deduped.setdefault(str(item.get("id")), item)
    seeds = list(deduped.values())
    pages=wiki_pages(seeds)
    qids=[(p.get("pageprops") or {}).get("wikibase_item") for p in pages.values()]
    entities=wd_entities(qids)
    people_ids=[]
    for ent in entities.values():
        for prop in ("P57","P161","P136"):
            people_ids.extend(claim_values(ent,prop)[:8])
    people=wd_entities(people_ids)
    movies=[];series=[]
    for seed in seeds:
        page=pages.get(str(seed["id"])) or {
            "pageid":seed["id"],"title":seed.get("title",""),
            "extract":seed.get("overview",""),"fullurl":seed.get("url",""),
            "thumbnail":{"source":seed.get("poster","")} if seed.get("poster") else {}
        }
        qid=(page.get("pageprops") or {}).get("wikibase_item")
        ent=entities.get(qid,{})
        item=make_item(seed,page,ent,people)
        if seed.get("media_type")=="movie" and is_movie(item):movies.append(item)
        elif seed.get("media_type")=="tv" and is_series(item):series.append(item)
    # Keep only Russian-titled catalogue records; do not silently insert English-only listings.
    movies=enrich_imdb(movies)
    series=enrich_imdb(series)
    series=enrich_tvmaze(series)
    movies=cache_catalogue_posters(movies)
    series=cache_catalogue_posters(series)
    movies.sort(key=lambda x:(bool(x["poster"]),bool(x["directors"]),bool(x["cast"]),bool(x["overview"])),reverse=True)
    series.sort(key=lambda x:(bool(x["poster"]),bool(x["rating"]),bool(x["cast"]),bool(x["overview"])),reverse=True)
    data={"updated_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),
          "language":"ru","region":"RU","movies":movies[:500],"series":series[:500],
          "recommendations":movies[:18]+series[:18],
          "sources":["Русская Википедия","Wikidata","IMDb ratings dataset","TVmaze"],
          "notice":"Рейтинги и сведения о съёмочной группе показываются только при наличии данных в источниках."}
    with open("data/catalog.json","w",encoding="utf-8") as f:json.dump(data,f,ensure_ascii=False,indent=2)
    print(f"Готово: {len(movies)} фильмов, {len(series)} сериалов.",flush=True)
    for name,items in (("Фильмы",movies),("Сериалы",series)):
        print(f"{name}: постеры {sum(bool(x.get('poster')) for x in items)}, рейтинги {sum(x.get('rating') is not None for x in items)}, режиссёры {sum(bool(x.get('directors')) for x in items)}, актёры {sum(bool(x.get('cast')) for x in items)}",flush=True)

if __name__=="__main__":main()
