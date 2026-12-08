(()=>{'use strict';
const STORAGE_KEY='yktpulseCinemaProvidersV2';
const OPEN_VIDEO_API='https://yktpulse-cinema-open-video.sakhagorniy.workers.dev/search';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'?u:null}catch{return null}};
const validProvider=x=>!!x&&typeof x.id==='string'&&/^[a-z0-9][a-z0-9-]{1,39}$/.test(x.id)&&typeof x.name==='string'&&x.name.length<=60&&typeof x.endpoint==='string'&&!!safeUrl(x.endpoint)&&Array.isArray(x.allowedDomains||[])&&(x.allowedDomains||[]).every(d=>typeof d==='string'&&/^[a-z0-9.-]+$/i.test(d));
function getProviders(){try{const v=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');return Array.isArray(v)?v.filter(validProvider).slice(0,30):[]}catch{return []}}
function saveProviders(list){localStorage.setItem(STORAGE_KEY,JSON.stringify(list.filter(validProvider).slice(0,30)))}
function registerProvider(manifest){if(!validProvider(manifest))throw Error('Некорректный манифест источника');const list=getProviders().filter(x=>x.id!==manifest.id);list.push({id:manifest.id,name:manifest.name,description:String(manifest.description||'').slice(0,180),endpoint:manifest.endpoint,allowedDomains:(manifest.allowedDomains||[]).slice(0,20)});saveProviders(list);return list}
function removeProvider(id){saveProviders(getProviders().filter(x=>x.id!==id))}
function permittedUrl(raw,provider){const u=safeUrl(raw);if(!u)return false;const allowed=[new URL(provider.endpoint).hostname,...(provider.allowedDomains||[])];return allowed.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))}
function normalizeStream(x,provider){if(!x||!['hls','mp4','embed'].includes(x.type)||!permittedUrl(x.url,provider))return null;const subtitles=Array.isArray(x.subtitles)?x.subtitles.slice(0,8).filter(s=>s&&typeof s.url==='string'&&permittedUrl(s.url,provider)).map(s=>({url:s.url,label:String(s.label||'Субтитры').slice(0,60),lang:String(s.lang||'ru').slice(0,8)})):[];return {id:String(x.id||provider.id+'-'+Math.random().toString(36).slice(2,8)),title:String(x.title||provider.name).slice(0,160),source:provider.name,quality:String(x.quality||'Авто').slice(0,40),audio:String(x.audio||'Оригинал').slice(0,60),type:x.type,url:x.url,subtitles,externalUrl:safeUrl(x.externalUrl)?.href||'',providerId:provider.id}}
async function fetchJson(url,signal){const r=await fetch(url,{signal,headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
async function search(context){const found=[],errors=[];
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),16000);
 try{
  const p=new URLSearchParams({q:context.title,year:String(context.year||'')});if(context.originalTitle&&context.originalTitle!==context.title)p.set('alt',context.originalTitle);
  if(context.type!=='tv'){try{const data=await fetchJson(OPEN_VIDEO_API+'?'+p,controller.signal);if(Array.isArray(data.errors))errors.push(...data.errors.map(x=>'Internet Archive: '+String(x)));for(const x of (Array.isArray(data.results)?data.results:[])){const u=safeUrl(x.playerUrl);if(!u||u.hostname!=='archive.org'||!/^\/embed\/[A-Za-z0-9._-]+$/.test(u.pathname))continue;found.push({id:'archive-'+found.length,title:String(x.title||context.title),source:'Internet Archive · Public Domain',quality:'Открытая запись',audio:'Оригинал',type:'embed',url:u.href,subtitles:[],externalUrl:safeUrl(x.itemUrl)?.href||'',providerId:'archive-open-video'})}}catch(e){errors.push('Internet Archive: '+e.message)}}

  const providers=getProviders();
  const jobs=providers.map(async provider=>{try{const u=new URL(provider.endpoint);u.searchParams.set('title',context.title);u.searchParams.set('year',String(context.year||''));u.searchParams.set('mediaType',context.type||'movie');if(context.tmdbId)u.searchParams.set('tmdbId',String(context.tmdbId));if(context.season)u.searchParams.set('season',String(context.season));if(context.episode)u.searchParams.set('episode',String(context.episode));const data=await fetchJson(u.href,controller.signal);const items=Array.isArray(data.results)?data.results:[];for(const item of items){const normalized=normalizeStream(item,provider);if(normalized)found.push(normalized)}}catch(e){errors.push(provider.name+': '+e.message)}});
  await Promise.allSettled(jobs);
 }finally{clearTimeout(timer)}
 return {results:found,errors};
}
let currentArtPlayer=null;
function loadScriptOnce(src,readyKey,globalName){
 if(window[globalName])return Promise.resolve(window[globalName]);
 if(window[readyKey])return window[readyKey];
 window[readyKey]=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=()=>window[globalName]?resolve(window[globalName]):reject(Error('Библиотека не создала '+globalName));s.onerror=()=>reject(Error('Не удалось загрузить '+globalName));document.head.appendChild(s)});
 return window[readyKey];
}
function loadArtCss(){
 if(document.querySelector('link[data-ykt-art-css]'))return;
 const link=document.createElement('link');link.rel='stylesheet';link.href='https://cdn.jsdelivr.net/npm/artplayer@5.2.5/dist/artplayer.css';link.dataset.yktArtCss='1';document.head.appendChild(link);
}
function loadArtPlayer(){loadArtCss();return loadScriptOnce('https://cdn.jsdelivr.net/npm/artplayer@5.2.5/dist/artplayer.js','__yktArtPromise','Artplayer')}
function loadHls(){return loadScriptOnce('https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js','__yktHlsPromise','Hls')}
function stop(){
 const host=$('watchHubFrame');
 if(currentArtPlayer){try{currentArtPlayer.destroy(false)}catch(e){}currentArtPlayer=null}
 if(!host)return;
 host.querySelectorAll('video').forEach(v=>{try{v.pause();v.removeAttribute('src');v.load()}catch(e){}});
 host.querySelectorAll('iframe').forEach(f=>{try{f.src='about:blank'}catch(e){}});
 host.innerHTML='';host.hidden=true;
}
function detectType(stream){
 if(stream.type==='hls'||stream.type==='mp4'||stream.type==='embed')return stream.type;
 const url=String(stream.url||'');
 if(/\.m3u8(?:$|[?#])/i.test(url))return 'hls';
 if(/\.mp4(?:$|[?#])/i.test(url))return 'mp4';
 return 'mp4';
}
async function play(stream){
 const host=$('watchHubFrame');if(!host)throw Error('Контейнер плеера не найден');
 stop();host.hidden=false;
 const kind=detectType(stream),url=kind==='embed'?safeUrl(stream.url):safeUrl(stream.url);
 if(!url)throw Error('Источник передал небезопасную или некорректную ссылку. Нужен HTTPS.');
 if(kind==='embed'){
  host.innerHTML='<iframe class="ykt-player-iframe" title="'+esc(stream.title||'Видео')+'" src="'+esc(url.href)+'" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
  return;
 }
 host.innerHTML='<div class="ykt-artplayer"></div>';
 const container=host.querySelector('.ykt-artplayer');
 container.style.cssText='width:100%;height:auto;aspect-ratio:16/9;min-height:240px;background:#050b13;border-radius:12px;overflow:hidden';
 const Artplayer=await loadArtPlayer();
 const customType={};
 if(kind==='hls')customType.m3u8=async function(video,source,art){
  if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=source;return}
  const Hls=await loadHls();
  if(!Hls||!Hls.isSupported())throw Error('Этот браузер не поддерживает HLS');
  if(art.hls)art.hls.destroy();
  const hls=new Hls({enableWorker:true,lowLatencyMode:false});
  hls.loadSource(source);hls.attachMedia(video);art.hls=hls;
  art.on('destroy',()=>hls.destroy());
  hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)art.notice.show='Поток недоступен или источник отклонил запрос'});
 };
 currentArtPlayer=new Artplayer({
  container:container,
  url:url.href,
  type:kind==='hls'?'m3u8':'',
  customType:customType,
  title:String(stream.title||'YKTPULSE Cinema'),
  poster:stream.poster||'',
  volume:0.8,
  autoplay:false,
  pip:true,
  autoSize:false,
  autoMini:true,
  screenshot:false,
  setting:true,
  playbackRate:true,
  aspectRatio:true,
  fullscreen:true,
  fullscreenWeb:true,
  miniProgressBar:true,
  mutex:true,
  backdrop:true,
  playsInline:true,
  theme:'#39cbd5',
  lang:'ru',
  moreVideoAttr:{playsInline:true,preload:'metadata'}
 });
 if(Array.isArray(stream.subtitles)&&stream.subtitles.length){
  const first=stream.subtitles.find(x=>x&&x.url);
  if(first&&currentArtPlayer.subtitle&&typeof currentArtPlayer.subtitle.switch==='function')currentArtPlayer.subtitle.switch(first.url,{type:(first.url.split('?')[0].split('.').pop()||'vtt').toLowerCase(),name:first.label||'Субтитры',style:{color:'#fff',fontSize:'20px'}});
 }
}
window.YKTPULSEPlayer={version:'1.1.0',getProviders,registerProvider,removeProvider,search,play,stop};
})();