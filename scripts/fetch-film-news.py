#!/usr/bin/env python3
"""Fetch public film-news and review RSS feeds for YKTPULSE Cinema."""
import hashlib, json, re, time, urllib.error, urllib.parse
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed

# Русскоязычные киноресурсы: заголовки и анонсы показываются читателям на русском.
FEEDS = [
    ("КиноПоиск · Новости", "https://www.kinopoisk.ru/news.rss", "Новости кино"),
    ("KinoNews.ru · Новости", "https://www.kinonews.ru/rss/", "Новости кино"),
    ("ВКИНО.РУ · Рецензии", "https://wcinema.ru/rss/feed/reviews", "Рецензия"),
    ("ВКИНО.РУ · Статьи и интервью", "https://wcinema.ru/rss/feed/articles", "Интервью и статьи"),
    ("Киновойс · Рецензии", "https://kinovoice.com/rss.xml", "Рецензия"),
]
NS = {"media": "http://search.yahoo.com/mrss/", "content": "http://purl.org/rss/1.0/modules/content/"}

class TextOnly(HTMLParser):
    def __init__(self):
        super().__init__(); self.parts=[]
    def handle_data(self, data):
        if data.strip(): self.parts.append(data.strip())

def plain(value):
    p=TextOnly()
    try: p.feed(value or "")
    except Exception: pass
    return re.sub(r"\s+", " ", " ".join(p.parts)).strip()

def child_text(node, names):
    for name in names:
        found=node.find(name)
        if found is not None and found.text: return found.text.strip()
    return ""

def parse_date(value):
    if not value: return ""
    try: return parsedate_to_datetime(value).astimezone(timezone.utc).isoformat()
    except Exception: return value

def fetch(feed):
    source, url, category = feed
    req=Request(url, headers={"User-Agent":"YKTPULSE-Cinema/1.0 (+https://yktpulse.github.io)","Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml"})
    last_error=None
    for attempt in range(3):
        try:
            with urlopen(req, timeout=22) as response:
                raw=response.read(4_000_000)
            break
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_error=exc
            if attempt==2:
                raise
            delay=2**attempt
            print(f"Retry {source} in {delay}s: {exc}",flush=True)
            time.sleep(delay)
    else:
        raise last_error
    root=ET.fromstring(raw)
    items=root.findall(".//item")
    if not items:
        items=root.findall("{http://www.w3.org/2005/Atom}entry")
    out=[]
    for item in items[:18]:
        title=child_text(item, ["title", "{http://www.w3.org/2005/Atom}title"])
        link=child_text(item, ["link"])
        if not link:
            el=item.find("{http://www.w3.org/2005/Atom}link")
            if el is not None: link=el.attrib.get("href","")
        desc=child_text(item, ["description", "{http://www.w3.org/2005/Atom}summary", "{http://purl.org/rss/1.0/modules/content/}encoded"])
        desc=plain(desc)[:900]
        date=child_text(item, ["pubDate", "{http://www.w3.org/2005/Atom}published", "{http://www.w3.org/2005/Atom}updated"])
        image=""
        enclosure=item.find("enclosure")
        if enclosure is not None and enclosure.attrib.get("type","").startswith("image/"):
            image=enclosure.attrib.get("url","")
        if not image:
            thumb=item.find("media:thumbnail", NS)
            if thumb is not None: image=thumb.attrib.get("url","")
        if not image:
            content=item.find("media:content", NS)
            if content is not None and content.attrib.get("medium")=="image": image=content.attrib.get("url","")
        if title and link.startswith("http"):
            out.append({"title":plain(title),"url":link,"summary":desc,"published":parse_date(date),"source":source,"category":category,"image":image})
    return out

all_items=[]
errors=[]
# Fetch independent feeds concurrently so one slow publisher does not delay the whole update.
with ThreadPoolExecutor(max_workers=min(6, len(FEEDS) or 1)) as pool:
    jobs={pool.submit(fetch, feed): feed for feed in FEEDS}
    for job in as_completed(jobs):
        feed=jobs[job]
        try:
            all_items.extend(job.result())
            print("OK:",feed[0])
        except Exception as exc:
            errors.append(feed[0]+": "+str(exc))
            print("WARN:",feed[0],str(exc))
# newest first, deduplicate canonical URLs
seen=set(); unique=[]
for item in all_items:
    key=item["url"].split("#")[0]
    if key not in seen:
        seen.add(key); unique.append(item)
def sort_key(item):
    try: return datetime.fromisoformat(item["published"].replace("Z","+00:00")).timestamp()
    except Exception: return 0
unique.sort(key=sort_key, reverse=True)
# Cache thumbnails locally in parallel so cards do not depend on remote hotlink permissions.
image_dir=Path("assets/news"); image_dir.mkdir(parents=True,exist_ok=True)
def cache_news_image(item):
    remote=item.get("image","")
    headers={"User-Agent":"Mozilla/5.0 (compatible; YKTPULSE-Cinema/1.0)","Accept":"text/html,image/avif,image/webp,image/png,image/jpeg,*/*"}
    try:
        if not remote.startswith("https://"):
            page=Request(item["url"],headers=headers)
            with urlopen(page,timeout=10) as response: markup=response.read(700_000).decode("utf-8","ignore")
            match=re.search(r"<meta[^>]+(?:property|name)=[\"'](?:og:image|twitter:image)[\"'][^>]+content=[\"']([^\"']+)",markup,re.I)
            if not match: match=re.search(r"<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+(?:property|name)=[\"'](?:og:image|twitter:image)",markup,re.I)
            remote=urllib.parse.urljoin(item["url"],match.group(1)) if match else ""
        if not remote.startswith("https://"): item["image"]=""; return
        req=Request(remote,headers={"User-Agent":headers["User-Agent"],"Accept":"image/avif,image/webp,image/png,image/jpeg,*/*"})
        with urlopen(req,timeout=12) as response:
            content_type=response.headers.get("Content-Type","").split(";")[0].lower()
            data=response.read(1_500_001)
        if not content_type.startswith("image/") or len(data)>1_500_000: item["image"]=""; return
        ext={"image/jpeg":".jpg","image/png":".png","image/webp":".webp","image/gif":".gif"}.get(content_type)
        if not ext: item["image"]=""; return
        filename=hashlib.sha256(remote.encode("utf-8")).hexdigest()[:20]+ext
        (image_dir/filename).write_bytes(data)
        item["image"]="./assets/news/"+filename
    except Exception as exc:
        print("IMAGE WARN:",item.get("url",""),str(exc),flush=True); item["image"]=""
with ThreadPoolExecutor(max_workers=12) as pool:
    list(pool.map(cache_news_image,unique[:60]))
payload={"updated_at":datetime.now(timezone.utc).isoformat(),"items":unique[:60],"sources":[{"name":f[0],"url":f[1],"category":f[2]} for f in FEEDS],"warnings":errors}
out=Path("data/film-news.json"); out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("Saved",len(payload["items"]),"items; warnings:",len(errors))
