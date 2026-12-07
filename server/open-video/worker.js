/**
 * YKTPULSE Cinema — legal open-film discovery API
 * Searches Internet Archive items explicitly marked Public Domain.
 * It does not proxy, download, or retransmit video bytes: playback stays
 * in Internet Archive's own embeddable player.
 */
const ORIGIN = "https://yktpulse.github.io";
const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=300"
};
const PD_MARK = /creativecommons\.org\/publicdomain\/mark\/1\.0|creativecommons\.org\/licenses\/publicdomain/i;
const VIDEO_FORMAT = /mpeg4|h\.264|h264|matroska|quicktime|webm|mpeg movie/i;

function response(data, status=200) {
  return new Response(JSON.stringify(data), {status, headers: JSON_HEADERS});
}
function cors(headers, origin) {
  const h = new Headers(headers);
  if (origin === ORIGIN) {
    h.set("access-control-allow-origin", ORIGIN);
    h.set("vary", "Origin");
    h.set("access-control-allow-methods", "GET, OPTIONS");
    h.set("access-control-allow-headers", "Content-Type");
  }
  return h;
}
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, {status:204, headers:cors({
        "access-control-allow-origin": origin === ORIGIN ? ORIGIN : "null",
        "access-control-allow-methods":"GET, OPTIONS",
        "access-control-allow-headers":"Content-Type",
        "access-control-max-age":"86400",
        "vary":"Origin"
      }, origin)});
    }
    if (origin && origin !== ORIGIN) return response({error:"Origin not allowed"},403);
    if (url.pathname === "/health") {
      const r=response({ok:true,service:"YKTPULSE Cinema Open Film Search",source:"Internet Archive",mode:"public-domain-only"});
      return new Response(r.body,{status:r.status,headers:cors(r.headers,origin)});
    }
    if (url.pathname !== "/search" || request.method !== "GET") {
      const r=response({error:"Not found"},404);
      return new Response(r.body,{status:r.status,headers:cors(r.headers,origin)});
    }
    const query=(url.searchParams.get("q")||"").trim().replace(/[\u0000-\u001f]/g," ").slice(0,100);
    if (query.length < 2) {
      const r=response({error:"Введите название минимум из двух символов"},400);
      return new Response(r.body,{status:r.status,headers:cors(r.headers,origin)});
    }
    try {
      const terms=query.split(/\s+/).filter(Boolean).map(x=>x.replace(/[^\p{L}\p{N}'-]/gu,"")).filter(Boolean);
      if (!terms.length) throw new Error("Некорректный запрос");
      const titleQuery=terms.map(x=>'title:'+JSON.stringify(x)).join(" AND ");
      const q='mediatype:movies AND licenseurl:http*publicdomain* AND ('+titleQuery+')';
      const apiUrl=new URL("https://archive.org/advancedsearch.php");
      apiUrl.searchParams.set("q",q);
      for (const f of ["identifier","title","year","licenseurl","description"]) apiUrl.searchParams.append("fl[]",f);
      apiUrl.searchParams.set("rows","12");
      apiUrl.searchParams.set("page","1");
      apiUrl.searchParams.set("output","json");
      const search=await fetch(apiUrl.toString(),{headers:{"accept":"application/json","user-agent":"YKTPULSE-Cinema/1.0"}});
      if(!search.ok) throw new Error("Internet Archive search unavailable ("+search.status+")");
      const payload=await search.json();
      const docs=payload?.response?.docs||[];
      const results=[];
      for (const doc of docs.slice(0,8)) {
        if(!doc.identifier) continue;
        const mr=await fetch("https://archive.org/metadata/"+encodeURIComponent(doc.identifier),{headers:{"accept":"application/json"}});
        if(!mr.ok) continue;
        const meta=await mr.json();
        const license=String(meta?.metadata?.licenseurl||doc.licenseurl||"");
        if(!PD_MARK.test(license)) continue;
        const files=Array.isArray(meta.files)?meta.files:[];
        const playable=files.some(f=>VIDEO_FORMAT.test(String(f.format||"")) && !String(f.name||"").startsWith("__"));
        if(!playable) continue;
        results.push({
          identifier:doc.identifier,
          title:String(doc.title||meta?.metadata?.title||doc.identifier).slice(0,220),
          year:String(doc.year||meta?.metadata?.year||"").slice(0,12),
          license,
          playerUrl:"https://archive.org/embed/"+encodeURIComponent(doc.identifier),
          itemUrl:"https://archive.org/details/"+encodeURIComponent(doc.identifier)
        });
      }
      const r=response({query,source:"Internet Archive",licensePolicy:"Public Domain Mark only",results});
      return new Response(r.body,{status:r.status,headers:cors(r.headers,origin)});
    } catch (error) {
      const r=response({error:"Не удалось выполнить поиск открытых фильмов",detail:String(error?.message||error)},502);
      return new Response(r.body,{status:r.status,headers:cors(r.headers,origin)});
    }
  }
};
