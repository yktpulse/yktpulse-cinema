(()=>{'use strict';
const STORAGE_KEY='yktpulseCinemaProvidersV2';
const OPEN_VIDEO_API='https://yktpulse-cinema.vercel.app/api/open-video/search';
const $=id=>document.getElementById(id);
const LAMPA_ORIGIN='https://yktpulse.github.io';
const LAMPA_BASE=new URL('./lampa/',document.baseURI).href;
let lampaFrame=null,lampaReadyPromise=null,lampaResolve=null,lampaReject=null,lampaReadyTimer=null,lampaLaunchTimer=null,lampaPlugins=[],lampaContext=null;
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
function sameLampaContext(a,b){return !!a&&!!b&&String(a.tmdbId||'')===String(b.tmdbId||'')&&(a.type||'movie')===(b.type||'movie')&&String(a.season||'')===String(b.season||'')&&String(a.episode||'')===String(b.episode||'')}
function sendLampa(type,payload){if(!lampaFrame||!lampaFrame.contentWindow)return;try{lampaFrame.contentWindow.postMessage({yktpulse:true,type:type,payload:payload||{}},LAMPA_ORIGIN)}catch(e){}}
function playerContent(){return $('watchHubFrame')?.querySelector('.ykt-player-content')||null}
function clearLampaLaunchTimer(){if(lampaLaunchTimer){clearTimeout(lampaLaunchTimer);lampaLaunchTimer=null}}
function armLampaLaunchTimer(){clearLampaLaunchTimer();lampaLaunchTimer=setTimeout(()=>{lampaLaunchTimer=null;const content=playerContent(),prompt=$('watchHubPrompt'),caption=$('watchHubCaption');if(prompt)prompt.textContent='Источник не вернул видеопоток';if(caption)caption.textContent='Поиск завершился без прямой ссылки на видео. Источник не передал поток.';if(content)content.innerHTML='<p class="ykt-lampa-message">Источник не предоставил воспроизводимый видеопоток за 30 секунд. Попробуй другой доступный источник.</p>';sendLampa('YKT_LAMPA_RESET',{})},30000)}
function showLampaChoices(payload){
 const content=playerContent();if(!content)return;
 const items=Array.isArray(payload.items)?payload.items:[];
 if(!items.length){content.innerHTML='<p class="ykt-lampa-message">Источник открыл дополнительный шаг, но не предоставил список вариантов.</p>';return}
 content.innerHTML='<div class="ykt-lampa-native"><h3>'+esc(payload.title||'Выберите вариант')+'</h3><div class="ykt-lampa-options">'+items.map((item,index)=>'<button type="button" class="watch-hub-option" data-lampa-choice="'+index+'" '+(item.disabled?'disabled':'')+'><span class="watch-hub-option-main"><span class="watch-hub-logo">▶</span><span><b>'+esc(item.title||('Вариант '+(index+1)))+'</b>'+(item.subtitle?'<small>'+esc(item.subtitle)+'</small>':'')+'</span></span><span class="watch-hub-arrow">Выбрать →</span></button>').join('')+'</div></div>';
 content.querySelectorAll('[data-lampa-choice]').forEach(button=>button.addEventListener('click',()=>{armLampaLaunchTimer();sendLampa('YKT_LAMPA_SELECT_CHOICE',{index:Number(button.dataset.lampaChoice)});}));
}
function handleLampaMessage(event){
 if(event.origin!==LAMPA_ORIGIN||!lampaFrame||event.source!==lampaFrame.contentWindow)return;
 const message=event.data;if(!message||!message.yktpulse)return;
 const payload=message.payload||{};
 if(message.type==='YKT_LAMPA_READY'){
  lampaPlugins=Array.isArray(payload.plugins)?payload.plugins:[];
  if(lampaReadyTimer)clearTimeout(lampaReadyTimer);
  const resolve=lampaResolve;lampaResolve=null;lampaReject=null;
  if(resolve)resolve({
   plugins:lampaPlugins,
   loaded:Array.isArray(payload.loaded)?payload.loaded:[],
   errors:Array.isArray(payload.errors)?payload.errors:[],
   pending:Number(payload.pending||0),
   timedOut:!!payload.timedOut,
   elapsedMs:Number(payload.elapsedMs||0),
   managerReady:!!payload.managerReady,
   configuredPlugins:Array.isArray(payload.configuredPlugins)?payload.configuredPlugins:[],
   manifestPluginCount:Number(payload.manifestPluginCount||0),
   manifestPluginNames:Array.isArray(payload.manifestPluginNames)?payload.manifestPluginNames:[],
   playerBridge:!!payload.playerBridge
  });
  return;
 }
 if(message.type==='YKT_LAMPA_PROGRESS'){
  const prompt=$('watchHubPrompt'),caption=$('watchHubCaption');
  if(prompt)prompt.textContent=payload.stage==='searching'?'Поиск выполняется':'Подготовка источника';
  if(caption)caption.textContent=String(payload.message||'Подготавливаем поиск…').replace(/lampa/gi,'источник');
  return;
 }
 if(message.type==='YKT_LAMPA_CHOICES'){
  clearLampaLaunchTimer();
  showLampaChoices(payload);
  const prompt=$('watchHubPrompt'),caption=$('watchHubCaption');
  if(prompt)prompt.textContent=String(payload.title||'Выберите вариант видео');
  if(caption)caption.textContent='Выбери нужную озвучку или видеопоток — список открыт в YKTPULSE.';
  return;
 }
 if(message.type==='YKT_LAMPA_NATIVE_PLAY'){
  clearLampaLaunchTimer();
  hideLampaRuntime();
  const prompt=$('watchHubPrompt'),caption=$('watchHubCaption');
  if(prompt)prompt.textContent='Источник не поддерживает встроенное воспроизведение';
  if(caption)caption.textContent='Плагин не передал прямую ссылку на видео.';
  const content=playerContent();
  if(content)content.innerHTML='<p class="ykt-lampa-message">Этот источник не предоставил ссылку, которую можно воспроизвести во встроенном плеере.</p>';
  return;
 }
 if(message.type==='YKT_LAMPA_STREAM'){
  clearLampaLaunchTimer();
  const content=playerContent();if(!content)return;
  const prompt=$('watchHubPrompt'),caption=$('watchHubCaption');
  if(prompt)prompt.textContent='Видеопоток получен';
  if(caption)caption.textContent='Подготавливаем встроенный плеер YKTPULSE…';
  const stream={title:payload.title||'Видео',url:payload.url,type:payload.type||'auto',quality:payload.quality||'',subtitles:Array.isArray(payload.subtitles)?payload.subtitles:[]};
  playStreamInto(content,stream).then(()=>{
   if(prompt)prompt.textContent='Поток готов';
   if(caption)caption.textContent='Источник: '+String(payload.title||'видеопоток')+'. Нажми ▶ в плеере, чтобы начать просмотр.';
  }).catch(error=>{
   if(prompt)prompt.textContent='Не удалось запустить видеопоток';
   if(caption)caption.textContent=error.message||'Проверь доступность источника.';
   content.innerHTML='<p class="ykt-lampa-message">'+esc(error.message||'Не удалось запустить поток')+'</p>';
  });
  return;
 }
 if(message.type==='YKT_LAMPA_ERROR'){
  clearLampaLaunchTimer();
  hideLampaRuntime();
  const reason=String(payload.reason||'').trim();
  const visibleMessage=String(payload.message||'Не удалось запустить источник.').replace(/Lampa/gi,'источник');
  if(lampaReject){if(lampaReadyTimer)clearTimeout(lampaReadyTimer);const reject=lampaReject;lampaResolve=null;lampaReject=null;lampaReadyPromise=null;const launchError=Error(visibleMessage+(reason?' — '+reason:''));launchError.diagnostics=payload.diagnostics||null;reject(launchError);}
  const content=playerContent();
  if(content){
   content.innerHTML='<p class="ykt-lampa-message">'+esc(visibleMessage)+'</p>'+(reason?'<details class="ykt-lampa-debug"><summary>Техническая причина</summary><pre>'+esc(reason)+'</pre></details>':'');
  }
 }
}
function ensureLampa(context){
 if(lampaFrame&&lampaReadyPromise&&sameLampaContext(lampaContext,context))return lampaReadyPromise;
 if(lampaFrame){hideLampaRuntime();try{lampaFrame.remove()}catch(e){}}
 if(lampaReadyTimer)clearTimeout(lampaReadyTimer);
 lampaFrame=null;lampaReadyPromise=null;lampaPlugins=[];lampaContext={...context};
 lampaReadyPromise=new Promise((resolve,reject)=>{lampaResolve=resolve;lampaReject=reject});
 const params=new URLSearchParams({tmdb:String(context.tmdbId||''),type:context.type==='tv'?'tv':'movie',title:String(context.title||''),originalTitle:String(context.originalTitle||context.title||''),year:String(context.year||''),poster:String(context.poster||''),imdbId:String(context.imdbId||'')});
 if(context.season)params.set('season',String(context.season));
 if(context.episode)params.set('episode',String(context.episode));
 const frame=document.createElement('iframe');
 frame.title='YKTPULSE source runtime';frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
 frame.setAttribute('allowfullscreen','');frame.allow='autoplay; fullscreen; picture-in-picture';
 // Keep the provider runtime rendered on iOS Safari. A visibility:hidden iframe
 // can be suspended by WebKit, leaving Online Mod stuck at its launch screen.
 frame.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;border:0;background:#050b13;visibility:visible;opacity:0.001;pointer-events:none;z-index:0;transform:translateZ(0);will-change:transform;';
 frame.src=LAMPA_BASE+'index.html?'+params.toString()+'&yktpulse_bridge=3&runtimeVersion=27&yktpulse_build=20261209v4';
 lampaFrame=frame;
 if(!window.__yktLampaMessageHandler){window.addEventListener('message',handleLampaMessage);window.__yktLampaMessageHandler=true}
 lampaReadyTimer=setTimeout(()=>{if(lampaReject){const reject=lampaReject;lampaResolve=null;lampaReject=null;lampaReadyPromise=null;if(lampaFrame){try{lampaFrame.remove()}catch(e){}lampaFrame=null}reject(Error('Не удалось подготовить источники за 25 секунд. Можно повторить подключение.'))}},25000);
 document.body.appendChild(frame);
 return lampaReadyPromise;
}

async function search(context){
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),10000);
 const results=[],errors=[],providers=getProviders();
 const archivePromise=(async()=>{
  if(context.type==='tv')return;
  try{
   const params=new URLSearchParams({q:context.title,year:String(context.year||'')});
   if(context.originalTitle&&context.originalTitle!==context.title)params.set('alt',context.originalTitle);
   const data=await fetchJson(OPEN_VIDEO_API+'?'+params,controller.signal);
   for(const x of (Array.isArray(data.results)?data.results:[])){
    const u=safeUrl(x.playerUrl),direct=safeUrl(x.videoUrl);
    const validEmbed=u&&u.hostname==='archive.org'&&/^\/embed\/[A-Za-z0-9._-]+$/.test(u.pathname);
    const validMp4=direct&&direct.hostname==='archive.org'&&/^\/download\/[A-Za-z0-9._-]+\/[^/]+\.mp4$/i.test(direct.pathname);
    if(!validMp4&&!validEmbed)continue;
    results.push({id:'archive-'+results.length,title:String(x.title||context.title),source:'Internet Archive · Public Domain',quality:validMp4?'MP4 · Открытая запись':'Открытая запись',audio:'Оригинал',type:validMp4?'mp4':'embed',url:validMp4?direct.href:u.href,subtitles:[],externalUrl:safeUrl(x.itemUrl)?.href||'',providerId:'archive-open-video'});
   }
   if(Array.isArray(data.errors))errors.push(...data.errors.map(String));
  }catch(error){errors.push('Каталог открытого кино: '+error.message)}
 })();
 const providerPromises=providers.map(async provider=>{
  try{
   const u=new URL(provider.endpoint);
   u.searchParams.set('title',context.title);
   u.searchParams.set('year',String(context.year||''));
   u.searchParams.set('mediaType',context.type||'movie');
   if(context.tmdbId)u.searchParams.set('tmdbId',String(context.tmdbId));
   if(context.season)u.searchParams.set('season',String(context.season));
   if(context.episode)u.searchParams.set('episode',String(context.episode));
   const data=await fetchJson(u.href,controller.signal);
   for(const item of (Array.isArray(data.results)?data.results:[])){
    const normalized=normalizeStream(item,provider);
    if(normalized)results.push(normalized);
   }
  }catch(error){errors.push(provider.name+': '+error.message)}
 });
 let lampaStatus={pluginCount:0,loadedCount:0,errorCount:0,pendingCount:0,timedOut:false,loading:true,pluginStatuses:[]};
 const lampaPromise=refreshLampa(context).then(found=>{
  results.push(...found.results);
  errors.push(...found.errors);
  lampaStatus=found.lampaStatus;
  return true;
 }).catch(error=>{
  errors.push('Lampa: '+(error.message||'Не удалось запустить среду расширений'));
  lampaStatus={pluginCount:0,loadedCount:0,errorCount:1,pendingCount:0,timedOut:true,loading:false,pluginStatuses:[],diagnostics:error&&error.diagnostics?error.diagnostics:null};
  return false;
 });
 let settled=false;
 const response={results,errors,searchState:'partial',providersComplete:false,_pending:null,lampaStatus};
 const allProviders=Promise.allSettled([archivePromise,...providerPromises,lampaPromise]).then(()=>{
  settled=true;
  response.providersComplete=true;
  response.lampaStatus=lampaStatus;
  return true;
 }).finally(()=>clearTimeout(timeout));
 const early=await Promise.race([allProviders.then(()=> 'done'),new Promise(resolve=>setTimeout(()=>resolve('partial'),1800))]);
 response.searchState=early;
 response.providersComplete=settled;
 if(settled)response.lampaStatus=lampaStatus;
 response._pending=allProviders;
 return response;
}
async function refreshLampa(context){
 const status=await ensureLampa(context);
 const results=(status.plugins||[]).map((plugin,index)=>({
  id:'lampa-'+index,title:String(plugin.name||'Источник '+(index+1)),
  source:String(plugin.name||'Источник'),
  quality:'Дополнительный поиск',audio:String(plugin.subtitle||''),type:'lampa-plugin',pluginIndex:index
 }));
 return {results,errors:status.errors||[],lampaStatus:{
  pluginCount:(status.plugins||[]).length,loadedCount:(status.loaded||[]).length,
  errorCount:(status.errors||[]).length,pendingCount:Number(status.pending||0),
  timedOut:!!status.timedOut,loading:false,pluginNames:(status.plugins||[]).map(x=>String(x.name||'Видеоплагин')),
  configuredPlugins:Array.isArray(status.configuredPlugins)?status.configuredPlugins:[],
  manifestPluginCount:Number(status.manifestPluginCount||0),
  manifestPluginNames:Array.isArray(status.manifestPluginNames)?status.manifestPluginNames:[],
  managerReady:!!status.managerReady,
  playerBridge:!!status.playerBridge,
  elapsedMs:Number(status.elapsedMs||0)
 }};
}
let currentArtPlayer=null,lampaCloseButton=null,lampaPreviousOverflow='';
function hideLampaRuntime(){
 if(lampaFrame){
  if(lampaFrame.parentNode!==document.body)document.body.appendChild(lampaFrame);
  lampaFrame.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;border:0;background:#050b13;visibility:visible;opacity:0.001;pointer-events:none;z-index:0;transform:translateZ(0);will-change:transform;';
  lampaFrame.setAttribute('aria-hidden','true');
 }
 if(lampaCloseButton){lampaCloseButton.remove();lampaCloseButton=null;}
 document.body.style.overflow=lampaPreviousOverflow;
}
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
 clearLampaLaunchTimer();
 hideLampaRuntime();
 const host=$('watchHubFrame');
 if(currentArtPlayer){try{currentArtPlayer.destroy(false)}catch(e){}currentArtPlayer=null}
 if(lampaFrame)sendLampa('YKT_LAMPA_RESET',{});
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
 return 'auto';
}
async function playStreamInto(content,stream){
 const kind=detectType(stream),url=safeUrl(stream.url);
 if(!url)throw Error('Источник передал небезопасную или некорректную ссылку. Нужен HTTPS.');
 if(kind==='embed'){
  content.innerHTML='<iframe class="ykt-player-iframe" title="'+esc(stream.title||'Видео')+'" src="'+esc(url.href)+'" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
  return;
 }
 if(kind==='mp4'||kind==='auto'){
  const video=document.createElement('video');video.className='ykt-player-video';video.controls=true;video.playsInline=true;video.setAttribute('webkit-playsinline','');video.preload='metadata';if(stream.poster)video.poster=stream.poster;content.appendChild(video);
  await new Promise((resolve,reject)=>{
   let settled=false;
   const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);video.removeEventListener('loadedmetadata',ready);video.removeEventListener('canplay',ready);video.removeEventListener('error',failed);error?reject(error):resolve()};
   const ready=()=>finish();
   const failed=()=>finish(Error('Браузер не смог открыть видеопоток. Возможно, источник недоступен из мобильной сети или не поддерживает прямое воспроизведение.'));
   const timer=setTimeout(()=>finish(Error('Видеопоток не ответил за 20 секунд.')),20000);
   video.addEventListener('loadedmetadata',ready,{once:true});video.addEventListener('canplay',ready,{once:true});video.addEventListener('error',failed,{once:true});video.src=url.href;video.load();
  });
  return;
 }
 content.innerHTML='<div class="ykt-artplayer"></div>';
 const container=content.querySelector('.ykt-artplayer');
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
 currentArtPlayer=new Artplayer({container:container,url:url.href,type:kind==='hls'?'m3u8':'',customType:customType,title:String(stream.title||'YKTPULSE Cinema'),poster:stream.poster||'',volume:0.8,autoplay:false,pip:true,autoSize:false,autoMini:true,screenshot:false,setting:true,playbackRate:true,aspectRatio:true,fullscreen:true,fullscreenWeb:true,miniProgressBar:true,mutex:true,backdrop:true,playsInline:true,theme:'#39cbd5',lang:'ru',moreVideoAttr:{playsInline:true,preload:'metadata'}});
 if(Array.isArray(stream.subtitles)&&stream.subtitles.length){
  const first=stream.subtitles.find(x=>x&&safeUrl(x.url));
  if(first&&currentArtPlayer.subtitle&&typeof currentArtPlayer.subtitle.switch==='function')currentArtPlayer.subtitle.switch(first.url,{type:(first.url.split('?')[0].split('.').pop()||'vtt').toLowerCase(),name:first.label||'Субтитры',style:{color:'#fff',fontSize:'20px'}});
 }
}
async function play(stream){
 const host=$('watchHubFrame');if(!host)throw Error('Контейнер плеера не найден');
 stop();host.hidden=false;
 const content=document.createElement('div');content.className='ykt-player-content';host.appendChild(content);
 if(stream.type==='lampa-plugin'){
  if(!lampaFrame)throw Error('Среда дополнительных источников не загружена. Повтори поиск.');
  // Keep the Lampa runtime mounted but invisible. Its DOM is used only as a
  // provider engine; source choices and the final video are rendered by YKTPULSE.
  hideLampaRuntime();
  content.innerHTML='<p class="ykt-lampa-message">Запускаем поиск источника…</p>';
  armLampaLaunchTimer();
  sendLampa('YKT_LAMPA_LAUNCH',{index:Number(stream.pluginIndex)});
  return;
 }
 await playStreamInto(content,stream);
}
window.YKTPULSEPlayer={version:'1.3.0',getProviders,registerProvider,removeProvider,search,refreshLampa,play,stop};
})();