(()=>{'use strict';
const API='https://yktpulse-tmdb.sakhagorniy.workers.dev/3',q=new URLSearchParams(location.search),root=document.getElementById('content');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const IMAGE_PROXY='https://yktpulse-tmdb.sakhagorniy.workers.dev/image/t/p';
const img=p=>p?IMAGE_PROXY+'/w500'+p:'';
const api=async p=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);try{const r=await fetch(API+p,{signal:controller.signal});if(!r.ok)throw Error('Ошибка загрузки данных ('+r.status+')');return await r.json()}catch(e){if(e.name==='AbortError')throw Error('Сервис отвечает слишком долго. Попробуй обновить страницу.');throw e}finally{clearTimeout(timer)}};
const year=x=>(x.release_date||x.first_air_date||'').slice(0,4);
const platformList=[['VK Видео','https://vk.com/video?q=','Поиск видеозаписей'],['YouTube','https://www.youtube.com/results?search_query=','Поиск видео'],['Rutube','https://rutube.ru/search/?query=','Поиск видео'],['Одноклассники Видео','https://ok.ru/video/search?st.query=','Поиск видео'],['Кинопоиск','https://www.kinopoisk.ru/index.php?kp_query=','Карточки и просмотр'],['Иви','https://www.ivi.ru/search/?q=','Каталог Иви'],['Okko','https://okko.tv/search?text=','Каталог Okko'],['Wink','https://wink.ru/search?query=','Каталог Wink'],['КИОН','https://kion.ru/search?query=','Каталог КИОН'],['START','https://start.ru/search?query=','Каталог START'],['PREMIER','https://premier.one/search?query=','Каталог PREMIER'],['Amediateka','https://amediateka.ru/search/?q=','Каталог Amediateka'],['Netflix','https://www.netflix.com/search?q=','Каталог Netflix']];
function platformLinks(title,y){const query=title+(y?' '+y:'');return '<div class="platforms">'+platformList.map(([name,url,desc])=>'<a class="platform" href="'+esc(url+encodeURIComponent(query))+'" target="_blank" rel="noopener noreferrer"><span><b>'+esc(name)+'</b><small>'+esc(desc)+'</small></span><span>↗</span></a>').join('')+'</div>'}
function customExtensionLinks(title,y){let items=[];try{const raw=JSON.parse(localStorage.getItem('yktpulseCinemaExtensionsV1')||'[]');if(Array.isArray(raw))items=raw.filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&x.type==='search-link'&&typeof x.url==='string'&&x.url.startsWith('https://')&&x.url.includes('{query}')&&!/[<>"']/.test(x.url)).slice(0,30)}catch(e){}if(!items.length)return '<p class="muted">Установленных пользовательских расширений пока нет. Их можно подключить в разделе <a href="extensions.html">«Расширения»</a>.</p>';const query=encodeURIComponent(title+(y?' '+y:''));return '<div class="platforms">'+items.map(x=>'<a class="platform" href="'+esc(x.url.replace('{query}',query))+'" target="_blank" rel="noopener noreferrer"><span><b>'+esc(x.name)+'</b><small>'+esc(x.description||'Пользовательское расширение · поиск по названию')+'</small></span><span>↗</span></a>').join('')+'</div>'}
const SAVE_KEY='yktpulseCinemaListsV1';
const SAVE_LISTS=['favorite','later','watched'];
function normalizeSaved(raw){const source=raw&&typeof raw==='object'?raw:{};return Object.fromEntries(SAVE_LISTS.map(key=>[key,Array.isArray(source[key])?source[key].filter(x=>x&&typeof x==='object'&&['movie','tv'].includes(x.type)&&x.id!=null&&typeof x.title==='string').slice(0,1000):[]]));}
function savedData(){try{return normalizeSaved(JSON.parse(localStorage.getItem(SAVE_KEY)))}catch(e){return normalizeSaved(null)}}
function saveTitleItem(item,list){if(!SAVE_LISTS.includes(list))return;const d=savedData(),items=d[list],i=items.findIndex(x=>String(x.id)===String(item.id)&&x.type===item.type);if(i>=0)items.splice(i,1);else items.unshift(item);localStorage.setItem(SAVE_KEY,JSON.stringify(d));renderSaveButtons(item)}
function renderSaveButtons(item){const box=document.getElementById('saveActions');if(!box)return;const d=savedData(),labels=[['favorite','♥ Избранное'],['later','＋ Посмотреть позже'],['watched','✓ Просмотрено']];box.innerHTML='<span class="save-hint">Добавь фильм или сериал в свой список:</span>'+labels.map(([k,label])=>'<button type="button" data-list="'+k+'" class="'+(d[k].some(x=>String(x.id)===String(item.id)&&x.type===item.type)?'active':'')+'" aria-pressed="'+d[k].some(x=>String(x.id)===String(item.id)&&x.type===item.type)+'">'+label+'</button>').join('');box.querySelectorAll('button[data-list]').forEach(button=>button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();saveTitleItem(item,button.dataset.list)}))}
function providerMarkup(data){return '<div class="provider-controls"><label for="providerRegion">Регион просмотра</label><select id="providerRegion" class="region-select"><option value="RU">Россия</option><option value="SE">Швеция</option><option value="FI">Финляндия</option><option value="EE">Эстония</option></select></div><div class="providers" id="providerResults"></div><p class="muted" style="font-size:12px">Доступность и тип доступа берутся из TMDB/JustWatch. Каталоги и права меняются; перед оформлением проверь условия на площадке.</p>'}
function setupProviders(data){const select=document.getElementById('providerRegion'),host=document.getElementById('providerResults');if(!select||!host)return;let saved='RU';try{saved=localStorage.getItem('yktpulseCinemaRegionV1')||'RU'}catch(e){}if(!['RU','SE','FI','EE'].includes(saved))saved='RU';select.value=saved;function render(){const code=select.value;try{localStorage.setItem('yktpulseCinemaRegionV1',code)}catch(e){}const r=data?.results?.[code];if(!r){host.innerHTML='<div class="provider-group"><h3>'+select.options[select.selectedIndex].text+'</h3><p class="muted">TMDB не предоставила данные о доступных площадках для этого региона.</p></div>';return}const groups=[['Подписка',r.flatrate],['Бесплатно',r.free],['С рекламой',r.ads],['Аренда',r.rent],['Покупка',r.buy]].filter(x=>x[1]?.length);host.innerHTML='<div class="provider-group"><h3>'+select.options[select.selectedIndex].text+'</h3>'+(groups.length?groups.map(([name,list])=>'<div class="provider-group-label">'+name+'</div><div class="provider-list">'+list.map(p=>{const match=platformList.find(x=>x[0].toLowerCase()===String(p.provider_name||'').toLowerCase());const currentTitle=document.querySelector('.hero h1')?.textContent||'',href=match?match[1]+encodeURIComponent(currentTitle):'https://www.google.com/search?q='+encodeURIComponent(p.provider_name+' официальный сайт '+currentTitle);return '<a class="provider" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+(p.logo_path?'<img loading="lazy" decoding="async" src="'+esc(img(p.logo_path))+'" alt="">':'')+esc(p.provider_name)+' <span aria-hidden="true">↗</span></a>'}).join('')+'</div>').join(''):'<p class="muted">Подтверждённых предложений в базе нет.</p>')+(r.link?'<a class="provider-open" href="'+esc(r.link)+'" target="_blank" rel="noopener noreferrer">Открыть все предложения региона ↗</a>':'')+'</div>'}select.addEventListener('change',render);render()}
function criticsAwardsMarkup(title,releaseYear,imdbId,type){
 return '<section class="block awards-block" id="awardsBlock"><div class="section-kicker">ФАКТЫ О ПРОИЗВЕДЕНИИ</div><h2>Награды и номинации</h2><div id="awardsContent" class="awards-content"><p class="muted">Проверяем данные в Wikidata…</p></div></section><section class="block critics-block" id="criticsBlock"><h2>Критики и рецензии</h2><p class="block-sub">Публикации о конкретном произведении. Если русскоязычных рецензий в базе нет, можно открыть поиск по профильным изданиям.</p><div id="reviewsContent" class="reviews-content"><p class="muted">Загружаем рецензии…</p></div><details class="critic-search"><summary>Другие источники и поиск публикаций</summary><div class="critic-links"><a class="critic-link" href="https://www.google.com/search?q='+encodeURIComponent('site:kinopoisk.ru '+title+' '+(releaseYear||'')+' рецензия')+'" target="_blank" rel="noopener">Кинопоиск ↗</a><a class="critic-link" href="https://www.google.com/search?q='+encodeURIComponent('site:film.ru '+title+' '+(releaseYear||'')+' рецензия')+'" target="_blank" rel="noopener">Film.ru ↗</a><a class="critic-link" href="https://www.google.com/search?q='+encodeURIComponent('site:daily.afisha.ru '+title+' '+(releaseYear||'')+' рецензия')+'" target="_blank" rel="noopener">Афиша Daily ↗</a></div></details></section>';
}
async function loadAwards(title,releaseYear,imdbId){
 const host=document.getElementById('awardsContent');if(!host)return;
 if(!imdbId){host.innerHTML='<p class="muted">Для этого произведения пока нет надёжного идентификатора, чтобы проверить награды без риска перепутать его с другим фильмом.</p>';return}
 try{
  const params=new URLSearchParams({action:'wbsearchentities',search:title,language:'ru',format:'json',limit:'10',origin:'*'});
  const search=await fetch('https://www.wikidata.org/w/api.php?'+params).then(r=>{if(!r.ok)throw Error('Wikidata');return r.json()});
  const ids=(search.search||[]).map(x=>x.id).filter(x=>/^Q\d+$/.test(x)).slice(0,10);
  if(!ids.length)throw Error('not found');
  const ep=new URLSearchParams({action:'wbgetentities',ids:ids.join('|'),props:'labels|claims',languages:'ru|en',format:'json',origin:'*'});
  const data=await fetch('https://www.wikidata.org/w/api.php?'+ep).then(r=>{if(!r.ok)throw Error('Wikidata');return r.json()});
  const entity=Object.values(data.entities||{}).find(e=>(e.claims?.P345||[]).some(c=>c.mainsnak?.datavalue?.value===imdbId));
  if(!entity){host.innerHTML='<p class="muted">Подтверждённые сведения о наградах пока не найдены. Это не означает, что у фильма или сериала нет наград.</p>';return}
  const claims=entity.claims||{},all=[...(claims.P166||[]).map(c=>({kind:'Награда',id:c.mainsnak?.datavalue?.value?.id,year:c.qualifiers?.P585?.[0]?.datavalue?.value?.time||'',category:c.qualifiers?.P1686?.[0]?.datavalue?.value?.id||''})),...(claims.P1411||[]).map(c=>({kind:'Номинация',id:c.mainsnak?.datavalue?.value?.id,year:c.qualifiers?.P585?.[0]?.datavalue?.value?.time||'',category:c.qualifiers?.P1686?.[0]?.datavalue?.value?.id||''}))].filter(x=>/^Q\d+$/.test(x.id||''));
  const idsAward=[...new Set(all.map(x=>x.id))];
  if(!idsAward.length){host.innerHTML='<p class="muted">В проверенной записи пока нет сведений о наградах и номинациях.</p>';return}
  const p=new URLSearchParams({action:'wbgetentities',ids:idsAward.join('|'),props:'labels|claims',languages:'ru',format:'json',origin:'*'});
  const d=await fetch('https://www.wikidata.org/w/api.php?'+p).then(r=>{if(!r.ok)throw Error('Wikidata');return r.json()});
  const names={},images={};for(const [id,e] of Object.entries(d.entities||{})){names[id]=e.labels?.ru?.value||'';const file=e.claims?.P18?.[0]?.mainsnak?.datavalue?.value;if(file)images[id]='https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(file.replace(/ /g,'_'))+'?width=240';}
  const rows=all.map(x=>({kind:x.kind,name:names[x.id],year:(x.year||'').match(/[0-9]{4}/)?.[0]||'',category:names[x.category]||'',image:images[x.id]||''})).filter(x=>x.name);
  const unique=[...new Map(rows.map(x=>[x.kind+'|'+x.name,x])).values()];
  host.innerHTML=unique.length?'<div class="award-list">'+unique.map(x=>'<article class="award-row">'+(x.image?'<img class="award-image" loading="lazy" decoding="async" src="'+esc(x.image)+'" alt="Изображение: '+esc(x.name)+'" onerror="this.hidden=true">':'<div class="award-no-image" aria-hidden="true">🏆</div>')+'<div><span class="award-kind">'+esc(x.kind)+'</span><b>'+esc(x.name)+'</b>'+(x.category?'<small>'+esc(x.category)+'</small>':'')+(x.year?'<small>'+esc(x.year)+'</small>':'')+'</div></article>').join('')+'</div><p class="award-source">Сведения сверены по IMDb ID · <a href="https://www.wikidata.org/wiki/'+entity.id+'" target="_blank" rel="noopener">источник</a></p>':'<p class="muted">В проверенной записи пока нет сведений о наградах и номинациях.</p>';
 }catch(e){host.innerHTML='<p class="muted">Не удалось проверить сведения о наградах. Попробуй обновить карточку позже.</p>'}
}
async function loadRussianReviews(type,id){
 const host=document.getElementById('reviewsContent');if(!host)return;
 try{const data=await api('/'+(type==='tv'?'tv/':'movie/')+id+'/reviews?'+new URLSearchParams({language:'ru-RU'}));const items=(data.results||[]).filter(x=>x.url).slice(0,5);
 host.innerHTML=items.length?items.map(x=>'<a class="review-row" href="'+esc(x.url)+'" target="_blank" rel="noopener"><b>'+esc(x.author||'Рецензия')+'</b><span>'+esc((x.content||'').replace(/\s+/g,' ').slice(0,220))+(x.content?.length>220?'…':'')+'</span><small>Открыть рецензию ↗</small></a>').join(''):'<p class="muted">В TMDB пока нет русскоязычных рецензий на это произведение. Ниже можно открыть поиск по профильным изданиям.</p>';
 }catch(e){host.innerHTML='<p class="muted">Не удалось загрузить рецензии. Поиск по изданиям доступен ниже.</p>'}
}
function people(items,role){if(!items?.length)return '';return '<div class="people">'+items.slice(0,18).map(p=>'<div class="person"><b>'+esc(p.name||p.original_name)+'</b><small>'+esc(role(p))+'</small></div>').join('')+'</div>'}
async function loadCatalogFallback(){
 // Render the local, bundled catalogue immediately. Never leave a blank card
 // while waiting for a third-party metadata proxy that may be unreachable.
 const response=await fetch('./data/catalog.json',{cache:'force-cache'});
 if(!response.ok)throw Error('Локальный каталог временно недоступен');
 const data=await response.json(),all=[...(data.movies||[]),...(data.series||[])];
 const item=all.find(x=>String(x.id)===q.get('catalog')&&(!q.get('source')||x.source===q.get('source'))) || all.find(x=>String(x.id)===q.get('catalog'));
 if(!item)throw Error('Запись не найдена в каталоге');
 renderFallback(item);
 const media=item.media_type==='tv'?'tv':'movie';
 // Enrichment is optional and happens only after the usable local card is visible.
 (async()=>{
  let match=null;
  if(item.imdb_id){
   try{
    const found=await api('/find/'+encodeURIComponent(item.imdb_id)+'?'+new URLSearchParams({external_source:'imdb_id'}));
    match=(media==='tv'?found.tv_results:found.movie_results)?.[0]||null;
   }catch(e){}
  }
  if(!match){
   const cleanTitle=String(item.title||'').replace(/\\s*\\((?:фильм|сериал)\\)\\s*$/i,'').trim();
   try{
    const params=new URLSearchParams({query:cleanTitle,language:'ru-RU',include_adult:'false',page:'1'});
    const results=await api('/search/multi?'+params);
    const normalize=v=>String(v||'').toLocaleLowerCase('ru').replace(/[ё]/g,'е').replace(/[^a-zа-я0-9]+/gi,' ').trim();
    const candidates=(results.results||[]).filter(x=>x.media_type===media&&normalize(x.title||x.name)===normalize(cleanTitle));
    match=candidates.sort((a,b)=>Math.abs(Number(year(a)||item.year)-Number(item.year||year(a)||0))-Math.abs(Number(year(b)||item.year)-Number(item.year||year(b)||0)))[0]||null;
   }catch(e){}
  }
  if(match){
   history.replaceState(null,'','?type='+media+'&id='+match.id);
   try{await loadTitle(media,match.id,item)}catch(e){/* keep the already rendered local card */}
  }
 })();
}
function renderFallback(x){
 const type=x.media_type==='tv'?'tv':'movie',title=x.title||'Без названия',releaseYear=x.year||'',poster=x.poster||'';
 const item={id:String(x.id),type,title,year:releaseYear,poster,source:'catalog',catalogId:String(x.id),catalogSource:x.source||''};
 root.className='';
 root.innerHTML='<section class="hero">'+(poster?'<img class="poster" loading="eager" fetchpriority="high" src="'+esc(poster)+'" alt="'+esc(title)+'">':'')+'<div><div class="eyebrow">'+(type==='tv'?'СЕРИАЛ':'ФИЛЬМ')+' · '+esc(releaseYear||'Год не указан')+'</div><h1>'+esc(title)+'</h1><div class="meta">'+(x.rating?'★ '+Number(x.rating).toFixed(1)+' / 10 · '+esc(x.rating_source||'Рейтинг'):'Рейтинг не указан')+'</div><p class="overview">'+esc(x.overview||'Описание отсутствует.')+'</p><div class="facts">'+(x.genres||[]).map(g=>'<span class="chip">'+esc(g)+'</span>').join('')+'</div><div class="save-actions" id="saveActions" aria-label="Мои списки"></div></div></section>'+inlineWatchMarkup(title,releaseYear)+'<section class="block" id="trailerBlock"><h2>Трейлер</h2><p class="block-sub">Официальный трейлер, если он доступен</p><div id="trailerContent"><p class="muted">Для этой записи пока ищем точную страницу TMDB. Поиск трейлера появится после сопоставления.</p></div></section><section class="block" id="creditsBlock"><h2>'+(type==='tv'?'Создатели и актёры':'Режиссёр и актёры')+'</h2>'+(x.directors?.length?'<h3>'+(type==='tv'?'Создатели':'Режиссёр')+'</h3>'+people(x.directors.map(name=>({name})),()=>'Создатель'):'')+(x.cast?.length?'<h3>В ролях</h3>'+people(x.cast.map(name=>({name})),()=>'Актёр'):'<p class="muted">Сведения о съёмочной группе пока не найдены.</p>')+'</section>'+criticsAwardsMarkup(title,releaseYear,x.imdb_id||'',type)+'<p class="footnote">Основные сведения взяты из локального каталога. Когда TMDB найдёт точное совпадение, страница автоматически дополнится официальным трейлером, рейтингом, доступностью и расширенными данными. YKTPULSE не размещает видеозаписи на своём сервере.</p>';
 renderSaveButtons(item);
 setupInlinePlayer(null,title,type,releaseYear,title,x.tmdb_id||'');
 loadAwards(title,releaseYear,x.imdb_id||'');
}
function inlineWatchMarkup(title,y){
 return '<section class="block watch-hub" id="inlineWatch"><h2>Смотреть в YKTPULSE</h2><p class="block-sub">Выбери источник — найденный видеопоток откроется в плеере прямо здесь.</p><div class="watch-hub-shell"><div class="watch-hub-screen" id="watchHubScreen"><div class="watch-hub-screen-mark">YKTPULSE <span>PLAYER</span></div><b id="watchHubPrompt">Готово к просмотру</b><p id="watchHubCaption">Нажми «Найти источники». После выбора источника видео появится в этом окне.</p><div id="watchHubFrame" class="player-shell" hidden></div><div id="watchHubMatches" class="watch-hub-matches"></div></div><div class="watch-hub-controls" id="watchHubControls"><button id="watchViaLampa" class="provider-open" type="button">▶ Найти источники</button><div id="watchHubOptions" class="watch-hub-options"><a href="./extensions.html">Управление плагинами ↗</a></div></div></div><p class="muted inline-player-note">Видеопоток воспроизводится во встроенном плеере YKTPULSE. Доступность источников зависит от их работы и поддержки прямого воспроизведения.</p></section>'
}
async function setupInlinePlayer(data,title,type,releaseYear,originalTitle='',tmdbId=''){
 const controls=document.getElementById('watchHubControls');
 const prompt=document.getElementById('watchHubPrompt');
 const caption=document.getElementById('watchHubCaption');
 const frame=document.getElementById('watchHubFrame');
 const matches=document.getElementById('watchHubMatches');
 const launchButton=document.getElementById('watchViaLampa');
 if(!controls||!prompt||!caption||!frame||!matches||!launchButton)return;

 const context={frame,matches,prompt,caption,title,iframe:null,plugins:[]};
 window.__yktpulseLampaContext=context;

 if(!window.__yktpulseLampaMessageListener){
  window.__yktpulseLampaMessageListener=true;
  window.addEventListener('message',async event=>{
   const ctx=window.__yktpulseLampaContext;
   if(!ctx||!ctx.iframe||event.source!==ctx.iframe.contentWindow||event.origin!==location.origin)return;
   const message=event.data;
   if(!message||!message.yktpulse)return;
   const payload=message.payload||{};
   if(message.type==='YKT_LAMPA_READY'){
    if(ctx.readyTimer){clearTimeout(ctx.readyTimer);ctx.readyTimer=null;}
    const plugins=Array.isArray(payload.plugins)?payload.plugins:[];
    ctx.plugins=plugins;
    if(!plugins.length){
     const errors=Array.isArray(payload.errors)?payload.errors:[];
     const loaded=Array.isArray(payload.loaded)?payload.loaded.length:0;
     ctx.prompt.textContent='Видеоплагины не зарегистрировались';
     ctx.caption.textContent='Lampa завершила загрузку расширений. Успешно загружено скриптов: '+loaded+'. Ошибок: '+errors.length+'. '+(errors.length?'Не загрузились: '+errors.slice(0,3).map(x=>String(x).split('?')[0]).join('; '):'Проверь доступность источников и их регистрацию в Lampa.')+' Обнови карточку после проверки адресов.';
     return;
    }
    const errors=Array.isArray(payload.errors)?payload.errors:[];
    ctx.prompt.textContent='Выбери источник';
    ctx.caption.textContent='Видеоплагинов: '+plugins.length+'. Скриптов загружено: '+(Array.isArray(payload.loaded)?payload.loaded.length:0)+'. Ошибок загрузки: '+errors.length+'. После выбора источник откроется здесь, а видеопоток перейдёт во встроенный плеер.';
    ctx.matches.innerHTML=plugins.map((plugin,index)=>'<button type="button" class="watch-hub-option" data-lampa-plugin="'+index+'"><span class="watch-hub-option-main"><span class="watch-hub-logo">▶</span><span><b>'+esc(plugin.name)+'</b><small>'+esc(plugin.subtitle||'Видеоплагин')+'</small></span></span><span class="watch-hub-arrow">Выбрать →</span></button>').join('');
    ctx.matches.querySelectorAll('[data-lampa-plugin]').forEach(button=>button.addEventListener('click',()=>{
     const index=Number(button.dataset.lampaPlugin);
     const plugin=ctx.plugins[index];
     if(!plugin||!ctx.iframe)return;
     ctx.iframe.style.display='block';
     ctx.prompt.textContent='Открываем '+plugin.name;
     ctx.caption.textContent='Выбери фильм или вариант воспроизведения в источнике. Сам видеопоток вернётся в YKTPULSE Player.';
     ctx.matches.innerHTML='';
     ctx.iframe.contentWindow.postMessage({yktpulse:true,type:'YKT_LAMPA_LAUNCH',payload:{index}},location.origin);
     ctx.frame.scrollIntoView({behavior:'smooth',block:'center'});
    }));
   }
   if(message.type==='YKT_LAMPA_STREAM'){
    try{
     if(ctx.iframe)ctx.iframe.style.display='none';
     ctx.prompt.textContent='Воспроизведение';
     ctx.caption.textContent=(payload.title||ctx.title)+(payload.quality?' · '+payload.quality:'');
     await window.YKTPULSEPlayer.play({
      url:payload.url,
      type:payload.type||'auto',
      title:payload.title||ctx.title,
      poster:document.querySelector('.poster')?.src||'',
      quality:payload.quality||'',
      subtitles:Array.isArray(payload.subtitles)?payload.subtitles:[]
     });
     const playerBar=document.createElement('div');
     playerBar.className='inline-player-top';
     const playerName=document.createElement('b');
     playerName.textContent='YKTPULSE PLAYER · '+(payload.title||ctx.title);
     const closePlayer=document.createElement('button');
     closePlayer.type='button';
     closePlayer.textContent='Закрыть';
     closePlayer.addEventListener('click',()=>{
      window.YKTPULSEPlayer.stop();
      ctx.frame.hidden=true;
      ctx.frame.innerHTML='';
      ctx.iframe=null;
      ctx.prompt.textContent='Готово к просмотру';
      ctx.caption.textContent='Нажми «Найти источники», чтобы выбрать другой источник.';
     });
     playerBar.append(playerName,closePlayer);
     ctx.frame.prepend(playerBar);
     ctx.frame.hidden=false;
     ctx.frame.scrollIntoView({behavior:'smooth',block:'center'});
    }catch(error){
     ctx.prompt.textContent='Не удалось запустить видеопоток';
     ctx.caption.textContent=error.message||'Источник не передал поддерживаемую ссылку на видео.';
    }
   }
   if(message.type==='YKT_LAMPA_ERROR'){
    ctx.prompt.textContent='Источник не смог передать видео';
    ctx.caption.textContent=payload.message||'Попробуй другой видеоплагин.';
   }
  });
 }

 const openLampa=()=>{
  const params=new URLSearchParams({tmdb:String(tmdbId),type:type==='tv'?'tv':'movie',title,originalTitle:originalTitle||title,year:String(releaseYear||'')});
  window.YKTPULSEPlayer.stop();
  frame.innerHTML='<div class="inline-player-top"><b>Дополнительные видеоплагины</b><button type="button" id="closeLampaFrame">Закрыть</button></div><iframe id="yktLampaFrame" title="Дополнительные видеоплагины" src="./lampa/?'+esc(params.toString())+'" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin" style="display:none;width:100%;height:min(68vh,680px);min-height:360px;border:0;background:#080d14"></iframe>';
  frame.hidden=false;
  context.iframe=document.getElementById('yktLampaFrame');
  // The Lampa interface stays hidden while extensions initialize; report a
  // clear timeout instead of leaving the user on an endless loading message.
  context.readyTimer=setTimeout(()=>{
   if(context.iframe&&context.prompt.textContent==='Подключаем дополнительные источники…'){
    context.prompt.textContent='Не удалось подключить видеоплагины';
    context.caption.textContent='Lampa не прислала ответ за 25 секунд. Проверь подключение и повтори попытку. Если ошибка повторится, источники могут быть недоступны.';
   }
  },25000);
  context.iframe.addEventListener('load',()=>{context.iframeLoadedAt=Date.now()},{once:true});
  document.getElementById('closeLampaFrame')?.addEventListener('click',()=>{
   if(context.iframe)context.iframe.src='about:blank';
   context.iframe=null;
   frame.innerHTML='';
   frame.hidden=true;
   matches.innerHTML='';
   prompt.textContent='Готово к просмотру';
   caption.textContent='Нажми «Найти источники», чтобы выполнить поиск.';
  });
  prompt.textContent='Подключаем дополнительные источники…';
  caption.textContent='Загружаем видеоплагины. После выбора найденное видео откроется в этом плеере.';
  frame.scrollIntoView({behavior:'smooth',block:'center'});
 };
 launchButton.onclick=async()=>{
  if(!tmdbId){
   prompt.textContent='Не найден ID TMDB';
   caption.textContent='Для этой карточки пока нет подтверждённого идентификатора фильма.';
   return;
  }
  if(!window.YKTPULSEPlayer){
   prompt.textContent='Видеоплеер не загрузился';
   caption.textContent='Обнови страницу и попробуй снова.';
   return;
  }
  launchButton.disabled=true;
  launchButton.textContent='Ищем источники…';
  matches.innerHTML='';
  frame.hidden=true;
  window.YKTPULSEPlayer.stop();
  prompt.textContent='Ищем доступные источники';
  caption.textContent='Проверяем каталог открытого видео и подключённые расширения…';
  try{
   const found=await window.YKTPULSEPlayer.search({title,originalTitle,year:releaseYear,type:type==='tv'?'tv':'movie',tmdbId:String(tmdbId)});
   const results=Array.isArray(found.results)?found.results:[];
   prompt.textContent=results.length?'Найдено источников: '+results.length:'В открытом каталоге совпадений нет';
   caption.textContent=results.length?'Выбери источник ниже — воспроизведение откроется здесь.':'Можно проверить дополнительные видеоплагины. Для них доступность зависит от самих источников.';
   matches.innerHTML=results.map((stream,index)=>'<button type="button" class="watch-hub-option" data-stream-index="'+index+'"><span class="watch-hub-option-main"><span class="watch-hub-logo">▶</span><span><b>'+esc(stream.source||'Видеоплеер')+'</b><small>'+esc(stream.title||title)+(stream.quality?' · '+esc(stream.quality):'')+'</small></span></span><span class="watch-hub-arrow">Смотреть →</span></button>').join('')+'<button type="button" class="watch-hub-option" data-lampa-open><span class="watch-hub-option-main"><span class="watch-hub-logo">＋</span><span><b>Дополнительные видеоплагины</b><small>Поиск через подключённые расширения Lampa</small></span></span><span class="watch-hub-arrow">Открыть →</span></button>';
   matches.querySelectorAll('[data-stream-index]').forEach(button=>button.addEventListener('click',async()=>{
    const stream=results[Number(button.dataset.streamIndex)];
    if(!stream)return;
    try{
     await window.YKTPULSEPlayer.play({...stream,poster:document.querySelector('.poster')?.src||''});
     const bar=document.createElement('div');
     bar.className='inline-player-top';
     const name=document.createElement('b');
     name.textContent='YKTPULSE PLAYER · '+(stream.title||title);
     const close=document.createElement('button');
     close.type='button';
     close.textContent='Закрыть';
     close.addEventListener('click',()=>{
      window.YKTPULSEPlayer.stop();
      frame.hidden=true;
      prompt.textContent='Готово к просмотру';
      caption.textContent='Нажми «Найти источники», чтобы выполнить поиск.';
     });
     bar.append(name,close);
     frame.prepend(bar);
     frame.hidden=false;
     prompt.textContent='Воспроизведение';
     caption.textContent=(stream.source||'Источник')+' · '+(stream.title||title);
     frame.scrollIntoView({behavior:'smooth',block:'center'});
    }catch(error){
     prompt.textContent='Не удалось запустить источник';
     caption.textContent=error.message||'Источник недоступен или не поддерживается браузером.';
    }
   }));
   matches.querySelector('[data-lampa-open]')?.addEventListener('click',openLampa);
   if(found.errors?.length&&!results.length)caption.textContent+=' Ошибка поиска: '+found.errors.slice(0,2).join('; ');
  }catch(error){
   prompt.textContent='Не удалось выполнить поиск';
   caption.textContent=error.message||'Проверь подключение и попробуй ещё раз.';
   matches.innerHTML='<button type="button" class="watch-hub-option" data-lampa-open><span class="watch-hub-option-main"><span class="watch-hub-logo">＋</span><span><b>Открыть дополнительные видеоплагины</b><small>Поиск через Lampa</small></span></span><span class="watch-hub-arrow">Открыть →</span></button>';
   matches.querySelector('[data-lampa-open]')?.addEventListener('click',openLampa);
  }finally{
   launchButton.disabled=false;
   launchButton.textContent='▶ Найти источники';
  }
  frame.scrollIntoView({behavior:'smooth',block:'nearest'});
 };
 prompt.textContent='Готово к просмотру';
 caption.textContent='Нажми «Найти источники». Результаты появятся здесь; сезоны и серии выбираются в выбранном источнике.';
}

async function loadTitle(type,id,fallback){
 const tv=type==='tv',endpoint=tv?'tv/':'movie/';
 const x=await api('/'+endpoint+id+'?'+new URLSearchParams({language:'ru-RU'}));
 const title=x.title||x.name||fallback?.title||'Без названия',poster=img(x.poster_path)||fallback?.poster||'',genres=(x.genres||[]).map(g=>g.name),countries=(x.production_countries||[]).map(c=>c.name),companies=(x.production_companies||[]).map(c=>c.name),runtime=tv?(x.episode_run_time||[]).filter(Boolean).join('–')+' мин/серия':(x.runtime?x.runtime+' мин':'');
 const facts=[...genres,...countries,runtime,x.status].filter(Boolean),backdrop=x.backdrop_path?IMAGE_PROXY+'/w780'+x.backdrop_path:'';
 root.className='';
 root.innerHTML='<section class="hero" style="'+(backdrop?'background-image:linear-gradient(90deg,rgba(7,19,33,.96),rgba(7,19,33,.82)),url('+esc(backdrop)+');background-size:cover;background-position:center':'')+'">'+(poster?'<img class="poster" loading="eager" fetchpriority="high" src="'+esc(poster)+'" alt="'+esc(title)+'">':'')+'<div><div class="eyebrow">'+(tv?'СЕРИАЛ':'ФИЛЬМ')+' · '+esc(year(x)||'Год не указан')+'</div><h1>'+esc(title)+'</h1><div class="meta">'+(x.vote_average?'★ '+Number(x.vote_average).toFixed(1)+' / 10 · ':'Рейтинг не указан · ')+'TMDB'+(x.vote_count?' · '+Number(x.vote_count).toLocaleString('ru-RU')+' оценок':'')+'</div><p class="overview">'+esc(x.overview||fallback?.overview||'Описание на русском пока отсутствует.')+'</p><div class="facts">'+facts.map(v=>'<span class="chip">'+esc(v)+'</span>').join('')+'</div>'+(tv?'<p class="muted">Сезонов: '+(x.number_of_seasons||'—')+' · Серий: '+(x.number_of_episodes||'—')+'</p>':'')+'<p><a class="tmdb-link" href="https://www.themoviedb.org/'+endpoint+id+'" target="_blank" rel="noopener noreferrer">Открыть на TMDB ↗</a></p><div class="save-actions" id="saveActions" aria-label="Мои списки"><span class="save-hint">Добавь фильм или сериал в свой список:</span></div></div></section>'+inlineWatchMarkup(title,year(x))+'<section class="block" id="trailerBlock"><h2>Трейлер</h2><p class="block-sub">Официальный трейлер, если он доступен в TMDB</p><div id="trailerContent"><p class="muted">Загрузим трейлер отдельно, чтобы карточка открылась быстрее…</p></div></section><section class="block" id="creditsBlock"><h2>'+(tv?'Создатели и актёры':'Режиссёр и актёры')+'</h2><p class="muted">Загружаем сведения о съёмочной группе…</p></section>'+(companies.length?'<section class="block"><h2>Производство</h2><p class="muted">'+companies.map(esc).join(' · ')+'</p></section>':'')+(tv?'<section class="block"><h2>Сезоны и серии</h2><p class="block-sub">Выбери сезон, чтобы открыть список эпизодов и их описания.</p><div class="season-controls" id="seasonControls"></div><div id="episodes" class="episodes"><p class="muted">Загружаем сезоны…</p></div></section>':'')+criticsAwardsMarkup(title,year(x),'',tv?'tv':'movie')+'<p class="footnote">Метаданные и рейтинг: The Movie Database (TMDB). Доступность платформ: TMDB/JustWatch. Видеоплагины подключаются отдельно; YKTPULSE не хранит видеозаписи на своём сервере.</p>';
 renderSaveButtons({id:String(id),type,title,year:year(x),poster,source:fallback?'catalog':'tmdb',...(fallback?{catalogId:String(fallback.id),catalogSource:fallback.source||''}:{})});
 setupInlinePlayer(null,title,tv?'tv':'movie',year(x),x.original_title||x.original_name||title,id);
 if(tv)setupSeasons(x);
 const observer=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(!entry.isIntersecting)return;observer.disconnect();loadRussianReviews(type,id);loadTrailer(type,id)})},{rootMargin:'500px'});
 ['trailerBlock','criticsBlock'].forEach(key=>{const node=document.getElementById(key);if(node)observer.observe(node)});
 // Credits, streaming availability and external IDs are non-critical: fetch in parallel after the visible card is rendered.
 const requests=await Promise.allSettled([
  api('/'+endpoint+id+'/credits?language=ru-RU'),
  api('/'+endpoint+id+'/watch/providers'),
  api('/'+endpoint+id+'/external_ids')
 ]);
 const credits=requests[0].status==='fulfilled'?requests[0].value:{},providers=requests[1].status==='fulfilled'?requests[1].value:null,external=requests[2].status==='fulfilled'?requests[2].value:{};
 if(providers)setupInlinePlayer(providers,title,tv?'tv':'movie',year(x),x.original_title||x.original_name||title,id);
 const cast=tv?(credits.cast||[]):(credits.cast||[]),crew=tv?(credits.crew||[]):(credits.crew||[]),directors=tv?(x.created_by||crew.filter(p=>p.job==='Creator'||p.job==='Executive Producer').slice(0,5)):crew.filter(p=>p.job==='Director');
 const creditHost=document.getElementById('creditsBlock');
 if(creditHost)creditHost.innerHTML='<h2>'+(tv?'Создатели и актёры':'Режиссёр и актёры')+'</h2>'+(directors.length?'<h3>'+(tv?'Создатели':'Режиссёр')+'</h3>'+people(directors,p=>p.job||'Создатель'):'')+(cast.length?'<h3>В ролях</h3>'+people(cast.slice(0,20),p=>p.character||'Актёр'):'')+(!directors.length&&!cast.length?'<p class="muted">Сведения о съёмочной группе пока недоступны.</p>':'');
 if(external.imdb_id)loadAwards(title,year(x),external.imdb_id);
}
async function loadTrailer(type,id){
 const host=document.getElementById('trailerContent');if(!host)return;
 try{
  let data=await api('/'+(type==='tv'?'tv/':'movie/')+id+'/videos?language=ru-RU');
  let videos=data.results||[];
  if(!videos.some(v=>v.site==='YouTube'&&v.type==='Trailer'&&v.official===true&&v.key)) {
   const en=await api('/'+(type==='tv'?'tv/':'movie/')+id+'/videos?language=en-US');
   videos=videos.concat(en.results||[]);
  }
  const video=videos.find(v=>v.site==='YouTube'&&v.type==='Trailer'&&v.official===true&&v.key&&/^[A-Za-z0-9_-]{6,20}$/.test(v.key))
    ||videos.find(v=>v.site==='YouTube'&&v.type==='Teaser'&&v.official===true&&v.key&&/^[A-Za-z0-9_-]{6,20}$/.test(v.key));
  if(!video){host.innerHTML='<div class="player-empty"><b>Официальный трейлер пока не найден</b><p class="muted">Попробуй открыть поиск по названию на YouTube. Встраиваем только официальные ролики, отмеченные правообладателем.</p><a class="provider-open" href="https://www.youtube.com/results?search_query='+encodeURIComponent((document.querySelector('.hero h1')?.textContent||'')+' official trailer')+'" target="_blank" rel="noopener noreferrer">Найти официальный трейлер ↗</a></div>';return}
  const videoUrl='https://www.youtube.com/watch?v='+encodeURIComponent(video.key);host.innerHTML='<div class="player-shell"><div class="player-top"><span class="player-live">ОФИЦИАЛЬНОЕ ВИДЕО</span><span class="player-source">YouTube</span></div><div class="trailer-frame"><iframe src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(video.key)+'?controls=1&rel=0&playsinline=1&modestbranding=1" title="'+esc(video.name||'Официальный трейлер')+'" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowfullscreen></iframe></div><div class="player-bottom"><span>'+esc(video.name||'Официальный трейлер')+'</span><a href="'+esc(videoUrl)+'" target="_blank" rel="noopener noreferrer">Открыть на YouTube ↗</a></div></div><p class="muted trailer-caption">Встроенный плеер YouTube. Здесь воспроизводятся официальные трейлеры и тизеры, а не полные фильмы.</p>';
 }catch(e){host.innerHTML='<p class="muted">Не удалось загрузить трейлер. Можно открыть его на странице TMDB.</p>'}
}
const EPISODE_PROGRESS_KEY='yktpulseEpisodeProgressV1';
function readEpisodeProgress(){try{const x=JSON.parse(localStorage.getItem(EPISODE_PROGRESS_KEY)||'{}');return x&&typeof x==='object'?x:{}}catch(e){return {}}}
function writeEpisodeProgress(data){try{localStorage.setItem(EPISODE_PROGRESS_KEY,JSON.stringify(data))}catch(e){}}
function episodeId(season,episode){return season+':'+episode}
function setupSeasons(show){
 const controls=document.getElementById('seasonControls'),episodes=document.getElementById('episodes'),seasons=(show.seasons||[]).filter(s=>s.season_number>=0);
 if(!seasons.length){episodes.innerHTML='<p class="muted">Список сезонов пока отсутствует.</p>';return}
 const progress=readEpisodeProgress()[String(show.id)]||[];
 controls.innerHTML=seasons.map((s,i)=>'<button class="season-btn '+(i===0?'active':'')+'" data-season="'+s.season_number+'">'+esc(s.name||('Сезон '+s.season_number))+'</button>').join('')+'<span class="episode-progress-summary">'+progress.length+' серий отмечено</span>';
 controls.querySelectorAll('button').forEach(b=>b.onclick=()=>{controls.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));loadSeason(Number(b.dataset.season),show.id,episodes)});
 const first=seasons.find(s=>s.season_number>0)||seasons[0];controls.querySelector('[data-season="'+first.season_number+'"]')?.click()
}
async function loadSeason(n,id,el){
 el.innerHTML='<p class="muted">Загружаем эпизоды…</p>';
 try{
  const s=await api('/tv/'+id+'/season/'+n+'?language=ru-RU'),progress=readEpisodeProgress(),showKey=String(id),watched=new Set(progress[showKey]||[]),items=s.episodes||[];
  const summary=()=>{const node=document.querySelector('.episode-progress-summary');if(node)node.textContent=watched.size+' серий отмечено'};
  el.innerHTML=items.map(e=>{const key=episodeId(n,e.episode_number),done=watched.has(key);return '<article class="episode '+(done?'is-watched':'')+'"><div class="episode-num">С'+String(n).padStart(2,'0')+' · Э'+String(e.episode_number).padStart(2,'0')+'</div><div><div class="episode-title-row"><h3>'+esc(e.name||'Эпизод '+e.episode_number)+'</h3><button class="episode-toggle" type="button" data-episode="'+key+'" aria-pressed="'+done+'">'+(done?'✓ Просмотрено':'Отметить просмотр')+'</button></div><p>'+esc(e.overview||'Описание серии пока отсутствует.')+'</p><p class="muted">'+esc(e.air_date||'Дата выхода не указана')+(e.runtime?' · '+e.runtime+' мин':'')+'</p><a href="https://www.themoviedb.org/tv/'+id+'/season/'+n+'/episode/'+e.episode_number+'" target="_blank" rel="noopener">Страница эпизода ↗</a></div></article>'}).join('')||'<p class="muted">Для этого сезона нет списка эпизодов.</p>';
  el.querySelectorAll('.episode-toggle').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.episode;if(watched.has(key))watched.delete(key);else watched.add(key);progress[showKey]=Array.from(watched);writeEpisodeProgress(progress);const done=watched.has(key);button.textContent=done?'✓ Просмотрено':'Отметить просмотр';button.setAttribute('aria-pressed',String(done));button.closest('.episode').classList.toggle('is-watched',done);summary()}));
  summary();
 }catch(e){el.innerHTML='<p class="error">Не удалось загрузить список серий.</p>'}
}
async function start(){try{if(q.has('catalog'))return await loadCatalogFallback();const type=q.get('type'),id=q.get('id');if(!type||!id)throw Error('Не указано произведение. Вернись на главную и выбери фильм или сериал.');await loadTitle(type,id)}catch(e){root.className='state';root.innerHTML='<h2>Не удалось загрузить карточку</h2><p class="error">'+esc(e.message)+'</p><p><a class="back" href="./">← Вернуться на главную</a></p>'}}start();
})();