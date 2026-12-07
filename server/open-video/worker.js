/**
 * YKTPULSE Cinema — legal public-domain video discovery.
 * Finds Internet Archive films with Public Domain Mark metadata.
 * Playback is embedded from Internet Archive; this Worker never proxies
 * or retransmits third-party video bytes.
 */
const ORIGIN = "https://yktpulse.github.io";
const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=180"
};
const PD_MARK = /creativecommons\\.org\\/(?:publicdomain\\/mark\\/1\\.0|licenses\\/publicdomain)/i;
const VIDEO_FORMAT = /mpeg4|h\\.?264|matroska|quicktime|webm|mpeg movie|avi/i;
const clean = value => String(value || "").normalize("NFKC").toLocaleLowerCase("ru")
  .replace(/[ё]/g, "е").replace(/[^\\p{L}\\p{N}]+/gu, " ").trim();
function response(data, status=200, origin="") {
  const headers = new Headers(JSON_HEADERS);
  if (origin === ORIGIN) {
    headers.set("access-control-allow-origin", ORIGIN);
    headers.set("vary", "Origin");
    headers.set("access-control-allow-methods", "GET, OPTIONS");
    headers.set("access-control-allow-headers", "Content-Type");
  }
  return new Response(JSON.stringify(data), {status, headers});
}
async function mapLimit(items, limit, fn) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i]); } catch (_) { out[i] = null; }
    }
  }));
  return out;
}
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, {status:204, headers:{
        "access-control-allow-origin": origin === ORIGIN ? ORIGIN : "null",
        "access-control-allow-methods":"GET, OPTIONS",
        "access-control-allow-headers":"Content-Type",
        "access-control-max-age":"86400",
        "vary":"Origin"
      }});
    }
    if (origin && origin !== ORIGIN) return response({error:"Origin not allowed"},403,origin);
    if (request.method !== "GET") return response({error:"Method not allowed"},405,origin);
    if (url.pathname === "/health") {
      return response({ok:true,service:"YKTPULSE Cinema Open Video Search",source:"Internet Archive",licensePolicy:"Public Domain Mark only",playback:"official Internet Archive embed"},200,origin);
    }
    if (url.pathname !== "/search") return response({error:"Not found",hint:"Use /search?q=Film+title&year=1927"},404,origin);

    const query=(url.searchParams.get("q")||"").replace(/[\\u0000-\\u001f]/g," ").trim().slice(0,100);
    const requestedYear=(url.searchParams.get("year")||"").match(/^(18|19|20)\\d{2}$/)?.[0] || "";
    const normalized=clean(query);
    const tokens=normalized.split(" ").filter(Boolean);
    if (tokens.length === 0) return response({error:"Введите название фильма"},400,origin);

    try {
      // Search exact phrase first; the local relevance check below prevents
      // broad token matches such as "General Mills" for "The General".
      const phrase='mediatype:movies AND title:' + JSON.stringify(query) + ' AND licenseurl:http*publicdomain*';
      const apiUrl=new URL("https://archive.org/advancedsearch.php");
      apiUrl.searchParams.set("q",phrase);
      for (const field of ["identifier","title","year","licenseurl"]) apiUrl.searchParams.append("fl[]",field);
      apiUrl.searchParams.set("rows","50");
      apiUrl.searchParams.set("page","1");
      apiUrl.searchParams.set("output","json");
      const search=await fetch(apiUrl.toString(),{headers:{"accept":"application/json","user-agent":"YKTPULSE-Cinema/1.1"}});
      if(!search.ok) throw new Error("Internet Archive search unavailable ("+search.status+")");
      const docs=(await search.json())?.response?.docs||[];
      const relevant=docs.map(doc=>{
        const title=String(doc.title||"");
        const candidate=clean(title);
        const exact=candidate===normalized;
        const hasAll=tokens.every(token=>candidate.split(" ").includes(token));
        const score=(exact?100:hasAll?50:0) - (requestedYear && String(doc.year||"")===requestedYear ? 0 : 1);
        return {...doc,_score:score};
      }).filter(doc=>doc._score>0)
        .sort((a,b)=>b._score-a._score)
        .slice(0,20);

      const checked=await mapLimit(relevant,6,async doc=>{
        if(!doc.identifier) return null;
        const mr=await fetch("https://archive.org/metadata/"+encodeURIComponent(doc.identifier),{headers:{"accept":"application/json"}});
        if(!mr.ok) return null;
        const meta=await mr.json();
        const license=String(meta?.metadata?.licenseurl||doc.licenseurl||"");
        if(!PD_MARK.test(license)) return null;
        const files=Array.isArray(meta.files)?meta.files:[];
        const playable=files.some(file=>VIDEO_FORMAT.test(String(file.format||"")) && !String(file.name||"").startsWith("__"));
        if(!playable) return null;
        const title=String(meta?.metadata?.title||doc.title||doc.identifier).slice(0,220);
        const year=String(meta?.metadata?.year||doc.year||"").slice(0,4);
        const exact=clean(title)===normalized;
        const yearMatch=!!(requestedYear && year===requestedYear);
        return {
          identifier:doc.identifier,title,year,license,
          match:exact?"Точное совпадение":(yearMatch?"Совпадает год":"Проверено по названию"),
          playerUrl:"https://archive.org/embed/"+encodeURIComponent(doc.identifier),
          itemUrl:"https://archive.org/details/"+encodeURIComponent(doc.identifier)
        };
      });
      const results=checked.filter(Boolean).sort((a,b)=>
        Number(clean(b.title)===normalized)-Number(clean(a.title)===normalized) ||
        Number(!!requestedYear && b.year===requestedYear)-Number(!!requestedYear && a.year===requestedYear)
      ).slice(0,8);
      return response({query,year:requestedYear||null,source:"Internet Archive",licensePolicy:"Public Domain Mark only",results},200,origin);
    } catch(error) {
      return response({error:"Не удалось выполнить поиск открытых фильмов",detail:String(error?.message||error)},502,origin);
    }
  }
};