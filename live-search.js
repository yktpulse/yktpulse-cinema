(()=>{
'use strict';
const API='https://yktpulse-cinema.vercel.app/api/3';
const input=document.getElementById('search'),panel=document.getElementById('liveResults'),modal=document.getElementById('modal'),detail=document.getElementById('detail');
if(!input||!panel||!modal||!detail)return;
// Search results are a floating layer on mobile, but retain their original desktop anchor.
const panelHome=panel.parentElement;
function positionResults(){
 const mobile=matchMedia('(max-width:700px)').matches;
 if(mobile&&panel.parentElement!==document.body)document.body.appendChild(panel);
 if(!mobile&&panel.parentElement!==panelHome)panelHome.appendChild(panel);
 if(!panel.classList.contains('open'))return;
 const rect=input.getBoundingClientRect();
 if(mobile){
  const top=Math.min(rect.bottom+8,window.innerHeight-110);
  const panelWidth=Math.min(window.innerWidth-28,480);
  panel.style.setProperty('position','fixed','important');
  panel.style.setProperty('top',top+'px','important');
  panel.style.setProperty('left','50%','important');
  panel.style.setProperty('right','auto','important');
  panel.style.setProperty('width',panelWidth+'px','important');
  panel.style.setProperty('transform','translateX(-50%)','important');
  panel.style.setProperty('max-height',Math.max(150,window.innerHeight-top-12)+'px','important');
  panel.style.setProperty('z-index','9999','important');
 }else{
  panel.style.removeProperty('position');panel.style.removeProperty('top');panel.style.removeProperty('left');
  panel.style.removeProperty('right');panel.style.removeProperty('width');panel.style.removeProperty('max-height');panel.style.removeProperty('z-index');panel.style.removeProperty('transform');
 }
}
const resultsObserver=new MutationObserver(positionResults);
resultsObserver.observe(panel,{attributes:true,attributeFilter:['class'],childList:true});
window.addEventListener('resize',positionResults,{passive:true});
window.addEventListener('scroll',positionResults,{passive:true});
window.visualViewport?.addEventListener('resize',positionResults,{passive:true});
window.visualViewport?.addEventListener('scroll',positionResults,{passive:true});
input.addEventListener('focus',positionResults);
input.addEventListener('input',positionResults);
let timer,seq=0,activeController=null;const resultCache=new Map();let localCatalogPromise=null;
const normalizeCatalogTitle=value=>String(value||'').toLocaleLowerCase('ru').replace(/[ё]/g,'е').replace(/\([^)]*\)/g,' ').replace(/\b(фильм|сериал|телесериал|мультфильм|аниме|сезон|часть)\b/g,' ').replace(/\b(19|20)\d{2}\b/g,' ').replace(/[^a-zа-я0-9]+/gi,' ').trim();
async function findLocalCatalog(query){
 try{
  if(!localCatalogPromise)localCatalogPromise=fetch('./data/catalog.json?v=20261209-capernaum',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('catalog unavailable');return r.json()});
  const data=await localCatalogPromise,needle=normalizeCatalogTitle(query);
  if(!needle)return [];
  const all=[...(data.movies||[]),...(data.series||[])],aliases={tt8267604:['Capernaum','Capharnaüm']};
  return all.map(item=>{
   const clean=String(item.title||'').replace(/\s*\((?:фильм|сериал)(?:,\s*\d{4})?\)\s*$/i,'').trim();
   const names=[clean,...(aliases[item.imdb_id]||[])].map(normalizeCatalogTitle).filter(Boolean);
   const exact=names.some(name=>name===needle);
   const prefix=!exact&&names.some(name=>name.startsWith(needle)&&needle.length>=3);
   return {item,clean,score:exact?3:prefix?2:0};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,8).map(({item,clean})=>({
   id:String(item.tmdb_id||item.id),media_type:item.media_type==='tv'?'tv':'movie',title:clean,
   release_date:item.year?String(item.year)+'-01-01':'',
   vote_average:item.rating||0,catalogId:String(item.id),catalogSource:String(item.source||''),
   catalogPoster:String(item.poster||''),original_title:String(item.original_title||item.title||''),imdb_id:String(item.imdb_id||''),tmdb_id:item.tmdb_id||''
  }));
 }catch(_){return []}
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const platformSites=[['VK Видео','vk.com'],['YouTube','youtube.com'],['Rutube','rutube.ru'],['Одноклассники Видео','ok.ru'],['Кинопоиск','kinopoisk.ru'],['Иви','ivi.ru'],['Okko','okko.tv'],['Wink','wink.ru'],['КИОН','kion.ru'],['START','start.ru'],['PREMIER','premier.one'],['Amediateka','amediateka.ru'],['Netflix','netflix.com']];
const heroPlatforms=document.getElementById('heroPlatforms');
if(heroPlatforms){
 heroPlatforms.innerHTML=platformSites.map(([name,domain])=>'<a class="platform-link" href="https://www.google.com/search?q='+encodeURIComponent('site:'+domain+' '+(input.value.trim()||'фильмы сериалы смотреть'))+'" target="_blank" rel="noopener noreferrer">'+esc(name)+' ↗</a>').join('');
 heroPlatforms.addEventListener('click',e=>{const link=e.target.closest('a.platform-link');if(!link)return;const pair=platformSites.find(([name])=>link.textContent.includes(name));if(pair)link.href='https://www.google.com/search?q='+encodeURIComponent('site:'+pair[1]+' '+(input.value.trim()||'фильмы сериалы смотреть'));});
}
const IMAGE_PROXY='https://yktpulse-cinema.vercel.app/api/image/t/p';
const img=p=>p?IMAGE_PROXY+'/w185'+p:'';
function attachPosterFallback(image,path){const candidates=[IMAGE_PROXY+'/w342'+path,IMAGE_PROXY+'/original'+path,'https://image.tmdb.org/t/p/w342'+path];let index=0;image.onerror=()=>{if(index<candidates.length){image.src=candidates[index++];return}const fallback=document.createElement('span');fallback.className='live-poster-fallback';fallback.textContent='Постер недоступен';image.replaceWith(fallback)}}
const api=async (p,signal)=>{const r=await fetch(API+p,{signal});if(!r.ok){let msg='API_ERROR';try{const d=await r.json();msg=d.status_message||d.error||msg}catch{}throw Error(r.status===401?'TMDB_AUTH_ERROR':msg)}return r.json()};
const msg=s=>{panel.innerHTML='<div class="live-empty">'+esc(s)+'</div>';panel.classList.add('open')};
const open=s=>{detail.innerHTML=s;modal.classList.add('open');panel.classList.remove('open')};
const close=()=>modal.classList.remove('open');
document.getElementById('close')?.addEventListener('click',close);modal.addEventListener('click',e=>{if(e.target===modal)close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.classList.remove('open');close()}});
function addRow(x){
 const isPerson=x.media_type==='person',title=x.title||x.name||'Без названия',year=(x.release_date||x.first_air_date||'').slice(0,4),poster=isPerson?img(x.profile_path):(x.catalogPoster?new URL(x.catalogPoster,document.baseURI).href:img(x.poster_path)),kind=isPerson?'Актёр / создатель':x.media_type==='tv'?'Сериал':'Фильм',country=(x.origin_country||[]).includes('KR')?' · Южная Корея':'';
 const b=document.createElement(isPerson?'button':'a');
 if(isPerson){b.type='button'}else{b.href=x.tmdb_id?'title.html?type='+(x.media_type==='tv'?'tv':'movie')+'&id='+encodeURIComponent(x.tmdb_id):(x.catalogId?'title.html?catalog='+encodeURIComponent(x.catalogId)+'&source='+encodeURIComponent(x.catalogSource||''):'title.html?type='+(x.media_type==='tv'?'tv':'movie')+'&id='+encodeURIComponent(x.id));let navigating=false;const navigate=event=>{if(navigating)return;navigating=true;event.preventDefault();input.blur();window.location.assign(b.href)};b.addEventListener('click',navigate);b.addEventListener('pointerup',navigate)}
 b.className='live-result';b.dataset.mediaType=x.media_type||'';b.dataset.itemId=String(x.id||'');b.style.cssText='width:100%;text-align:left;color:inherit;background:transparent;border:0;font:inherit';
 b.innerHTML=(poster?'<img loading="lazy" src="'+esc(poster)+'" alt="">':'<div class="live-poster-fallback">Нет постера</div>')+'<span><b>'+esc(title)+'</b><small>'+kind+(isPerson?' · открыть фильмографию':' · '+esc(year||'Год не указан')+country+(x.vote_average?' · ★ '+Number(x.vote_average).toFixed(1):''))+'</small></span>';if(poster){const image=b.querySelector('img');if(!x.catalogPoster)attachPosterFallback(image,isPerson?x.profile_path:x.poster_path)}
 if(isPerson)b.addEventListener('click',()=>openPerson(x).catch(()=>msg('Не удалось загрузить фильмографию. Попробуй ещё раз.')));
 panel.appendChild(b)
}
async function openPerson(person){
 const [profile,credits]=await Promise.all([
  api('/person/'+encodeURIComponent(person.id)+'?'+new URLSearchParams({language:'ru-RU'})),
  api('/person/'+encodeURIComponent(person.id)+'/combined_credits?'+new URLSearchParams({language:'ru-RU'}))
 ]);
 const items=(credits.cast||[]).filter(x=>x.media_type==='movie'||x.media_type==='tv')
  .sort((a,b)=>(b.popularity||0)-(a.popularity||0)).slice(0,30);
 const knownFor=(person.known_for||[]).filter(x=>x.media_type==='movie'||x.media_type==='tv').slice(0,4);
 const portrait=profile.profile_path?IMAGE_PROXY+'/w342'+profile.profile_path:'';
 const biography=String(profile.biography||'').trim();
 const markup='<div class="detail-section person-profile">'+
  '<div style="display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap">'+
   (portrait?'<img src="'+esc(portrait)+'" alt="'+esc(profile.name||person.name||'')+'" style="width:116px;max-width:32%;aspect-ratio:2/3;object-fit:cover;border-radius:10px;border:1px solid #31516b">':'')+
   '<div style="flex:1;min-width:180px"><span class="kicker">АКТЁР / СОЗДАТЕЛЬ</span><h2 style="margin:5px 0 8px">'+esc(profile.name||person.name||'Фильмография')+'</h2>'+
   (profile.known_for_department?'<p class="note">'+esc(profile.known_for_department)+'</p>':'')+
   (profile.birthday?'<p class="note">Дата рождения: '+esc(profile.birthday)+(profile.place_of_birth?' · '+esc(profile.place_of_birth):'')+'</p>':'')+
   '</div></div>'+
  (biography?'<p style="white-space:pre-line;line-height:1.6;color:#c5d3e1;margin:16px 0">'+esc(biography.length>1400?biography.slice(0,1400)+'…':biography)+'</p>':'<p class="note">Биография пока не предоставлена TMDB.</p>')+
  (knownFor.length?'<h3>Известен по</h3><div class="person-film-list">'+knownFor.map(x=>'<button class="live-result" type="button" data-person-type="'+x.media_type+'" data-person-id="'+x.id+'" style="width:100%;text-align:left;color:inherit;background:transparent;border:0;font:inherit"><span><b>'+esc(x.title||x.name||'Без названия')+'</b><small>'+(x.media_type==='tv'?'Сериал':'Фильм')+' · '+esc((x.release_date||x.first_air_date||'').slice(0,4)||'Год не указан')+'</small></span></button>').join('')+'</div>':'')+
  '<h3>Фильмография</h3><p class="note">Выбери фильм или сериал, чтобы открыть его карточку.</p>'+
  '<div class="person-film-list">'+(items.length?items.map(x=>'<button class="live-result" type="button" data-person-type="'+x.media_type+'" data-person-id="'+x.id+'" style="width:100%;text-align:left;color:inherit;background:transparent;border:0;font:inherit"><span><b>'+esc(x.title||x.name||'Без названия')+'</b><small>'+(x.media_type==='tv'?'Сериал':'Фильм')+' · '+esc((x.release_date||x.first_air_date||'').slice(0,4)||'Год не указан')+(x.character?' · '+esc(x.character):'')+'</small></span></button>').join(''):'<p class="note">Фильмография пока не найдена.</p>')+'</div></div>';
 open(markup);
 detail.querySelectorAll('[data-person-id]').forEach(b=>b.addEventListener('click',()=>location.href='title.html?type='+b.dataset.personType+'&id='+encodeURIComponent(b.dataset.personId)));
}
const enToRu={q:'й',w:'ц',e:'у',r:'к',t:'е',y:'н',u:'г',i:'ш',o:'щ',p:'з','[':'х',']':'ъ',a:'ф',s:'ы',d:'в',f:'а',g:'п',h:'р',j:'о',k:'л',l:'д',';':'ж',"'":'э',z:'я',x:'ч',c:'с',v:'м',b:'и',n:'т',m:'ь',',':'б','.':'ю'}; 
function russianLayout(q){
 const letters=(q.match(/[a-z]/gi)||[]).length;
 if(!letters||/[а-яё]/i.test(q)||/https?:|@/.test(q))return '';
 return Array.from(q).map(ch=>{const low=ch.toLowerCase(),ru=enToRu[low];return ru?(ch===ch.toUpperCase()?ru.toUpperCase():ru):ch}).join('');
}
async function search(q,n,controller){
 const cacheKey=q.toLocaleLowerCase('ru').trim(),cached=resultCache.get(cacheKey);
 if(cached&&Date.now()-cached.time<120000){if(n===seq){const data=cached.data;renderSearchResults(data.responses||data,q,n,data.localItems||[])}return}
 const localPromise=findLocalCatalog(q);
 const converted=russianLayout(q),normalized=q.toLocaleLowerCase('ru').replace(/ё/g,'е').trim(),koreanSubstitute=/подмен|вступительн|daelisuneung|the substitute/i.test(normalized),terms=[q];
 if(converted&&converted.toLocaleLowerCase('ru')!==q.toLocaleLowerCase('ru'))terms.push(converted);
 if(koreanSubstitute)terms.push('Daerisuneung','The Substitute','대리수능','Вступительный экзамен');
 const localItems=await Promise.race([localPromise,new Promise(resolve=>setTimeout(()=>resolve([]),2500))]);
 if(n!==seq)return;
 if(localItems.length)renderSearchResults([],q,n,localItems);
 else msg(converted?'Ищем запрос и проверяем русскую раскладку…':'Ищем фильмы, сериалы и актёров…');
 const timeout=setTimeout(()=>controller.abort(),20000);
 try{
  const params=term=>new URLSearchParams({query:term,language:'ru-RU',include_adult:'false',page:'1'});
  const uniqueTerms=[...new Set(terms)],responses=[];
  // Fast path: one request for the exact query. Alternate keyboard layouts
  // and title aliases are queried only when the primary search has no hits.
  responses.push(await api('/search/multi?'+params(uniqueTerms[0]),controller.signal));
  const hasPrimaryHits=(responses[0]?.results||[]).some(x=>x.media_type==='movie'||x.media_type==='tv'||(x.media_type==='person'&&x.profile_path));
  if(!hasPrimaryHits&&uniqueTerms.length>1){
   const fallback=await Promise.all(uniqueTerms.slice(1).map(term=>api('/search/multi?'+params(term),controller.signal)));
   responses.push(...fallback);
  }
  if(n!==seq)return;
  resultCache.set(cacheKey,{time:Date.now(),data:{responses,localItems}});if(resultCache.size>40)resultCache.delete(resultCache.keys().next().value);
  renderSearchResults(responses,q,n,localItems);
 }catch(e){
  if(n!==seq)return;
  if(e.name==='AbortError')msg('Поиск не ответил за 20 секунд. Проверь мобильное соединение и попробуй ещё раз.');
  else msg('Поиск временно недоступен. Ошибка: '+(e.message||'неизвестная ошибка'));
 }finally{clearTimeout(timeout);if(activeController===controller)activeController=null}
}
function renderSearchResults(responses,q,n,localItems=[]){
 const converted=russianLayout(q),normalized=q.toLocaleLowerCase('ru').replace(/ё/g,'е').trim(),koreanSubstitute=/подмен|вступительн|daelisuneung|the substitute/i.test(normalized),unpack=d=>(d?.results||[]).filter(x=>x.media_type==='movie'||x.media_type==='tv'||(x.media_type==='person'&&x.profile_path)),merged=[],seen=new Set(),seenTitles=new Set();
 const addUnique=item=>{const key=item.media_type+':'+item.id,titleKey=item.media_type+':'+normalizeCatalogTitle(item.title||item.name);if(seen.has(key)||seenTitles.has(titleKey))return;seen.add(key);seenTitles.add(titleKey);merged.push(item)};
 localItems.forEach(addUnique);responses.forEach(response=>unpack(response).forEach(addUnique));if(koreanSubstitute){const korean=merged.filter(x=>x.media_type==='tv'&&(x.origin_country||[]).includes('KR'));merged.splice(0,merged.length,...korean.sort((a,b)=>(b.popularity||0)-(a.popularity||0)),...merged.filter(x=>!korean.includes(x)))}const items=merged.filter(x=>x.media_type==='movie'||x.media_type==='tv'),people=merged.filter(x=>x.media_type==='person');panel.innerHTML='';if(converted&&items.length){const h=document.createElement('div');h.className='live-heading';h.textContent='Также проверили русскую раскладку: '+converted;panel.appendChild(h)}if(items.length){const h=document.createElement('div');h.className='live-heading';h.textContent=koreanSubstitute?'Южнокорейские дорамы и другие совпадения':'Фильмы и сериалы';panel.appendChild(h);items.slice(0,14).forEach(addRow)}if(people.length){const h=document.createElement('div');h.className='live-heading';h.textContent='Актёры и создатели';panel.appendChild(h);people.slice(0,6).forEach(addRow)}if(!items.length&&!people.length){msg(responses.some(Boolean)?'Ничего не найдено. Попробуй другое название.':'Поиск временно недоступен. Попробуй ещё раз.');return}panel.classList.add('open')
}
function discoveryBlock(title,year){const q='"'+title+'"'+(year?' '+year:'')+' смотреть';const sites=[['VK Видео','vk.com/video'],['YouTube','youtube.com'],['Rutube','rutube.ru/video'],['Одноклассники Видео','ok.ru/video'],['Кинопоиск','kinopoisk.ru'],['Иви','ivi.ru'],['Okko','okko.tv'],['Wink','wink.ru'],['КИОН','kion.ru'],['START','start.ru'],['PREMIER','premier.one'],['Amediateka','amediateka.ru'],['Netflix','netflix.com']];const links=sites.map(([name,domain])=>'<a class="btn" style="min-height:36px;padding:0 12px;font-size:12px" href="https://www.google.com/search?q='+encodeURIComponent(q+' site:'+domain)+'" target="_blank" rel="noopener noreferrer">'+esc(name)+' ↗</a>').join('');return '<div class="detail-section"><h3>Поиск на видеоплощадках</h3><p class="note">Ссылки открывают поиск по названию на выбранной площадке. Это результаты поиска, а не подтверждение наличия фильма или прав на публикацию.</p><div style="display:flex;gap:8px;flex-wrap:wrap">'+links+'</div><p class="note" style="margin-top:12px">Перед просмотром проверь канал, правообладателя и доступность в своём регионе. YKTPULSE не размещает и не транслирует видео.</p></div>'}
function providersBlock(data,title,year){const r=data?.results?.RU;const groups=r?[['Подписка',r.flatrate],['Бесплатно',r.free],['С рекламой',r.ads],['Аренда',r.rent],['Покупка',r.buy]]:[];const body=groups.filter(g=>g[1]?.length).map(([name,list])=>'<div style="margin:12px 0"><b>'+name+'</b><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'+list.map(p=>'<span style="display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid #4a3441;border-radius:9px;background:#241923">'+(p.logo_path?'<img src="'+esc(img(p.logo_path))+'" style="width:22px;height:22px;object-fit:contain" alt="">':'')+esc(p.provider_name)+'</span>').join('')+'</div></div>').join('');return '<div class="detail-section"><h3>Где смотреть в России</h3>'+(body||'<p class="note">TMDB не нашла подтверждённые предложения для России. Ниже можно отдельно поискать название на видеоплощадках.</p>')+(r?.link?'<p><a class="btn btn-primary" href="'+esc(r.link)+'" target="_blank" rel="noopener">Открыть варианты просмотра ↗</a></p>':'')+'<p class="note">Данные о подписке, аренде и покупке предоставляются TMDB/JustWatch и могут меняться.</p></div>'+discoveryBlock(title,year)}
async function openTitle(item){const type=item.media_type==='tv'?'tv':'movie';location.href='title.html?type='+type+'&id='+encodeURIComponent(item.id)}

function scheduleSearch(immediate){
 clearTimeout(timer);
 const q=input.value.trim();
 if(activeController){activeController.abort();activeController=null}
 if(q.length<2){seq++;panel.classList.remove('open');panel.innerHTML='';return}
 const n=++seq,controller=new AbortController();activeController=controller;
 panel.innerHTML='<div class="live-empty">Ищем совпадения…</div>';
 panel.classList.add('open');
 const run=()=>{if(n===seq&&!controller.signal.aborted)search(q,n,controller)};
 if(immediate)run();else timer=setTimeout(run,180);
}
input.addEventListener('input',()=>scheduleSearch(false));
input.addEventListener('change',()=>scheduleSearch(true));
input.addEventListener('compositionend',()=>scheduleSearch(true));
input.addEventListener('keydown',e=>{
 if(e.key==='Enter'||e.key==='NumpadEnter'||e.key==='Go'||e.key==='Search'){
  e.preventDefault();
  scheduleSearch(true);
 }
});
const updateResponsivePlaceholder=()=>{input.placeholder=matchMedia('(min-width:701px)').matches?'Поиск фильма, сериала или актёра':'Название фильма, сериала или актёр…'};
updateResponsivePlaceholder();
window.addEventListener('resize',updateResponsivePlaceholder,{passive:true});
input.setAttribute('autocomplete','off');
input.setAttribute('autocorrect','off');
input.setAttribute('autocapitalize','none');
input.setAttribute('spellcheck','false');
const mobileSearchStyle=document.createElement('style');
mobileSearchStyle.textContent='@media(max-width:700px){body>#liveResults{position:fixed!important;z-index:9999!important;overflow-y:auto!important;overscroll-behavior:contain!important;background:rgba(8,17,30,.99)!important;border:1px solid #536a83!important;border-radius:14px!important;box-shadow:0 20px 70px #000e!important;backdrop-filter:blur(18px)!important}.live-result{min-height:76px}.live-result img,.live-poster-fallback{width:44px;height:62px}}';
document.head.appendChild(mobileSearchStyle);
document.addEventListener('click',e=>{if(e.target.closest('.live-result'))return;if(!e.target.closest('.search-wrap'))panel.classList.remove('open')});
})();