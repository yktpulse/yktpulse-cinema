/**
 * YKTPULSE Cinema — legal public-domain video discovery.
 * Finds Internet Archive films with Public Domain Mark metadata.
 * Playback is embedded from Internet Archive; this Worker never proxies
 * or retransmits third-party video bytes.
 */
const ORIGIN = "https://yktpulse.github.io";
const JSON_HEADERS = {"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=180"};
const PD_MARK = /creativecommons\.org\/(?:publicdomain\/mark\/1\.0|licenses\/publicdomain)/i;
const VIDEO_FORMAT = /mpeg4|h\.?264|matroska|quicktime|webm|mpeg movie|avi/i;
const clean = value => String(value || "").normalize("NFKC").toLocaleLowerCase("ru").replace(/[ё]/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
function response(data,status=200,origin="") {
 const headers=new Headers(JSON_HEADERS);
 if(origin===ORIGIN){headers.set("access-control-allow-origin",ORIGIN);headers.set("vary","Origin");headers.set("access-control-allow-methods","GET, OPTIONS");headers.set("access-control-allow-headers","Content-Type");}
 return new Response(JSON.stringify(data),{status,headers});
}
async function mapLimit(items,limit,fn){
 const out=[];let next=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;try{out[i]=await fn(items[i]);}catch(_){out[i]=null;}}}));
 return out;
}
export default {async fetch(request){
 const url=new URL(request.url),origin=request.headers.get("Origin")||"";
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"access-control-allow-origin":origin===ORIGIN?ORIGIN:"null","access-control-allow-methods":"GET, OPTIONS","access-control-allow-headers":"Content-Type","access-control-max-age":"86400","vary":"Origin"}});
 if(origin&&origin!==ORIGIN)return response({error:"Origin not allowed"},403,origin);
 if(request.method!=="GET")return response({error:"Method not allowed"},405,origin);
 if(url.pathname==="/health")return response({ok:true,service:"YKTPULSE Cinema Open Video Search",source:"Internet Archive",licensePolicy:"Public Domain Mark only",playback:"official Internet Archive embed"},200,origin);
 if(url.pathname!=="/search")return response({error:"Not found",hint:"Use /search?q=Film+title&year=1927"},404,origin);
 const query=(url.searchParams.get("q")||"").replace(/[\\u0000-\\u001f]/g," ").trim().slice(0,100);
 const alternatives=(url.searchParams.get("alt")||"").split("|").map(x=>x.replace(/[\\u0000-\\u001f]/g," ").trim().slice(0,100)).filter(Boolean);
 const requestedYear=(url.searchParams.get("year")||"").match(/^(18|19|20)\\d{2}$/)?.[0]||"";
 const aliases=[...new Set([query,...alternatives].map(clean).filter(Boolean))];
 if(!aliases.length)return response({error:"Введите название фильма"},400,origin);
 try{
  const searches=await Promise.all(aliases.map(async alias=>{
   const phrase='mediatype:movies AND title:'+JSON.stringify(alias)+' AND licenseurl:http*publicdomain*';
   const apiUrl=new URL("https://archive.org/advancedsearch.php");apiUrl.searchParams.set("q",phrase);
   for(const field of ["identifier","title","year","licenseurl"])apiUrl.searchParams.append("fl[]",field);
   apiUrl.searchParams.set("rows","50");apiUrl.searchParams.set("page","1");apiUrl.searchParams.set("output","json");
   const search=await fetch(apiUrl.toString(),{headers:{"accept":"application/json","user-agent":"YKTPULSE-Cinema/1.2"},signal:AbortSignal.timeout(8000)});
   if(!search.ok)throw new Error("Internet Archive search unavailable ("+search.status+")");
   return (await search.json())?.response?.docs||[];
  }));
  const byId=new Map();for(const doc of searches.flat())if(doc.identifier&&!byId.has(doc.identifier))byId.set(doc.identifier,doc);
  const docs=[...byId.values()];
  const matchesAlias=value=>aliases.includes(clean(value));
  const relevant=docs.filter(doc=>matchesAlias(doc.title)&&(!requestedYear||!doc.year||String(doc.year)===requestedYear)).slice(0,12);
  const checked=await mapLimit(relevant,4,async doc=>{
   const mr=await fetch("https://archive.org/metadata/"+encodeURIComponent(doc.identifier),{headers:{"accept":"application/json"},signal:AbortSignal.timeout(7000)});
   if(!mr.ok)return null;
   const meta=await mr.json(),license=String(meta?.metadata?.licenseurl||doc.licenseurl||"");
   if(!PD_MARK.test(license))return null;
   const files=Array.isArray(meta.files)?meta.files:[];
   if(!files.some(file=>VIDEO_FORMAT.test(String(file.format||""))&&!String(file.name||"").startsWith("__")))return null;
   const title=String(meta?.metadata?.title||doc.title||doc.identifier).slice(0,220),year=String(meta?.metadata?.year||doc.year||"").slice(0,4);
   if(!matchesAlias(title)||(requestedYear&&year&&year!==requestedYear))return null;
   return {identifier:doc.identifier,title,year,license,match:aliases[0]===clean(title)?"Точное совпадение":"Совпадение по оригинальному названию",playerUrl:"https://archive.org/embed/"+encodeURIComponent(doc.identifier),itemUrl:"https://archive.org/details/"+encodeURIComponent(doc.identifier)};
  });
  const results=checked.filter(Boolean).sort((a,b)=>Number(!!requestedYear&&b.year===requestedYear)-Number(!!requestedYear&&a.year===requestedYear)).slice(0,8);
  return response({query,alternatives,year:requestedYear||null,source:"Internet Archive",licensePolicy:"Public Domain Mark only",checked:docs.length,results},200,origin);
 }catch(error){return response({error:"Не удалось выполнить поиск открытых фильмов",detail:String(error?.message||error)},502,origin);}
}};
