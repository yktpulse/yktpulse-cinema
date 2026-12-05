#!/usr/bin/env python3
import json, os, time, urllib.parse, urllib.request, datetime, re, html
UA='YKTPULSE-Cinema/3.0 (free public catalogue)'
API='https://ru.wikipedia.org/w/api.php'
def get(url, timeout=90):
    req=urllib.request.Request(url,headers={'User-Agent':UA,'Accept':'application/json'})
    with urllib.request.urlopen(req,timeout=timeout) as r: return json.load(r)
def wikidata(kind, limit):
    clause='?item wdt:P31/wdt:P279* wd:Q11424.' if kind=='movie' else '?item wdt:P31/wdt:P279* wd:Q5398426.'
    query="""SELECT ?item ?itemLabel ?article ?date ?genreLabel WHERE {
      TYPECLAUSE
      ?article schema:about ?item; schema:isPartOf <https://ru.wikipedia.org/>.
      OPTIONAL { ?item wdt:P577 ?date. }
      OPTIONAL { ?item wdt:P136 ?genre. }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "ru,en". }
    } ORDER BY DESC(?date) LIMIT LIMITNUM""".replace('TYPECLAUSE',clause).replace('LIMITNUM',str(limit))
    url='https://query.wikidata.org/sparql?'+urllib.parse.urlencode({'query':query,'format':'json'})
    rows=get(url).get('results',{}).get('bindings',[])
    items={}
    for r in rows:
        qid=r.get('item',{}).get('value','').rsplit('/',1)[-1]
        if not qid: continue
        x=items.setdefault(qid,{'id':qid,'source':'Русская Википедия','media_type':kind,'title':r.get('itemLabel',{}).get('value','Без названия'),'overview':'','poster':'','year':'','genres':[],'rating':None,'url':r.get('article',{}).get('value','https://www.wikidata.org/wiki/'+qid)})
        if not x['year'] and r.get('date',{}).get('value'): x['year']=r['date']['value'][:4]
        g=r.get('genreLabel',{}).get('value')
        if g and g not in x['genres']: x['genres'].append(g)
    return list(items.values())
def enrich(items):
    mapping={}
    for x in items:
        title=urllib.parse.unquote(x['url'].rsplit('/',1)[-1]).replace('_',' ')
        mapping.setdefault(title,[]).append(x)
    titles=list(mapping)
    for i in range(0,len(titles),35):
        params={'action':'query','format':'json','formatversion':'2','prop':'extracts|pageimages|info','explaintext':'1','exintro':'1','exchars':'850','piprop':'thumbnail|name','pilicense':'free','pithumbsize':'500','inprop':'url','titles':'|'.join(titles[i:i+35])}
        try: pages=get(API+'?'+urllib.parse.urlencode(params)).get('query',{}).get('pages',[])
        except Exception as e:
            print('Wikipedia error:',e); continue
        for p in pages:
            if p.get('missing'): continue
            title=p.get('title','')
            for x in mapping.get(title,[]):
                x['title']=title
                x['overview']=re.sub(r'\\s+',' ',html.unescape(p.get('extract',''))).strip()
                x['poster']=(p.get('thumbnail') or {}).get('source','')
                x['url']=p.get('fullurl') or x['url']
        time.sleep(.25)
    return items
def tvmaze():
    out=[]
    for page in range(2):
        try: batch=get('https://api.tvmaze.com/shows?page='+str(page))
        except Exception as e: print('TVmaze:',e); break
        for x in batch:
            im=x.get('image') or {}
            poster=im.get('original') or im.get('medium')
            if not poster: continue
            out.append({'id':str(x['id']),'source':'TVmaze','media_type':'tv','title':x.get('name') or 'Без названия','overview':re.sub(r'<[^>]+>',' ',x.get('summary') or '').strip(),'poster':poster,'year':(x.get('premiered') or '')[:4],'genres':x.get('genres') or [],'rating':(x.get('rating') or {}).get('average'),'url':x.get('url') or ''})
        time.sleep(.5)
    return out[:100]
def main():
    movies=enrich(wikidata('movie',220))
    series=enrich(wikidata('tv',160))
    seen={x['title'].casefold() for x in series}
    for x in tvmaze():
        if x['title'].casefold() not in seen and len(series)<260: series.append(x); seen.add(x['title'].casefold())
    picks=[x for x in movies+series if x.get('overview')]
    picks.sort(key=lambda x:x.get('year') or '0000',reverse=True)
    data={'updated_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'movies':movies,'series':series,'recommendations':picks[:36]}
    os.makedirs('data',exist_ok=True)
    with open('data/catalog.json','w',encoding='utf-8') as f: json.dump(data,f,ensure_ascii=False,indent=2)
    print('Обновлено:',len(movies),'фильмов,',len(series),'сериалов')
if __name__=='__main__': main()
