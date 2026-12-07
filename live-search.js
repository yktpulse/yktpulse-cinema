(()=>{
'use strict';
const API='https://yktpulse-tmdb.sakhagorniy.workers.dev/3';
const input=document.getElementById('search'),panel=document.getElementById('liveResults'),modal=document.getElementById('modal'),detail=document.getElementById('detail');
if(!input||!panel||!modal||!detail)return;
let timer,seq=0;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const platformSites=[['VK Видео','vk.com'],['YouTube','youtube.com'],['Rutube','rutube.ru'],['Одноклассники Видео','ok.ru'],['Кинопоиск','kinopoisk.ru'],['Иви','ivi.ru'],['Okko','okko.tv'],['Wink','wink.ru'],['КИОН','kion.ru'],['START','start.ru'],['PREMIER','premier.one'],['Amediateka','amediateka.ru'],['Netflix','netflix.com']];
const heroPlatforms=document.getElementById('heroPlatforms');
if(heroPlatforms){
 heroPlatforms.innerHTML=platformSites.map(([name,domain])=>'<a class="platform-link" href="https://www.google.com/search?q='+encodeURIComponent('site:'+domain+' '+(input.value.trim()||'фильмы сериалы смотреть'))+'" target="_blank" rel="noopener noreferrer">'+esc(name)+' ↗</a>').join('');
 heroPlatforms.addEventListener('click',e=>{const link=e.target.closest('a.platform-link');if(!link)return;const pair=platformSites.find(([name])=>link.textContent.includes(name));if(pair)link.href='https://www.google.com/search?q='+encodeURIComponent('site:'+pair[1]+' '+(input.value.trim()||'фильмы сериалы смотреть'));});
}
const img=p=>p?'https://image.tmdb.org/t/p/w500'+p:'';
const api=async p=>{const r=await fetch(API+p);if(!r.ok){let msg='API_ERROR';try{const d=await r.json();msg=d.status_message||d.error||msg}catch{}throw Error(r.status===401?'TMDB_AUTH_ERROR':msg)}return r.json()};
const msg=s=>{panel.innerHTML='<div class="live-empty">'+esc(s)+'</div>';panel.classList.add('open')};
const open=s=>{detail.innerHTML=s;modal.classList.add('open');panel.classList.remove('open')};
const close=()=>modal.classList.remove('open');
document.getElementById('close')?.addEventListener('click',close);modal.addEventListener('click',e=>{if(e.target===modal)close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.classList.remove('open');close()}});
function addRow(x){
 const isPerson=x.media_type==='person',title=x.title||x.name||'Без названия',year=(x.release_date||x.first_air_date||'').slice(0,4),poster=img(isPerson?x.profile_path:x.poster_path),kind=isPerson?'Актёр / создатель':x.media_type==='tv'?'Сериал':'Фильм',country=(x.origin_country||[]).includes('KR')?' · Южная Корея':'';
 const b=document.createElement('button');b.type='button';b.className='live-result';b.style.cssText='width:100%;text-align:left;color:inherit;background:transparent;border:0;font:inherit';
 b.innerHTML=(poster?'<img loading="lazy" src="'+esc(poster)+'" alt="">':'<div style="width:48px;height:68px;flex:none;background:#30232d;border-radius:6px"></div>')+'<span><b>'+esc(title)+'</b><small>'+kind+(isPerson?' · открыть фильмографию':' · '+esc(year||'Год не указан')+country+(x.vote_average?' · ★ '+Number(x.vote_average).toFixed(1):''))+'</small></span>';
 b.onclick=()=>isPerson?openPerson(x).catch(()=>msg('Не удалось загрузить фильмографию. Попробуй ещё раз.')):openTitle(x).catch(()=>msg('Не удалось загрузить карточку. Попробуй ещё раз.'));
 panel.appendChild(b)
}
async function openPerson(person){
 const data=await api('/person/'+encodeURIComponent(person.id)+'/combined_credits?'+new URLSearchParams({language:'ru-RU'}));
 const items=(data.cast||[]).filter(x=>x.media_type==='movie'||x.media_type==='tv').sort((a,b)=>(b.popularity||0)-(a.popularity||0)).slice(0,30);
 const markup='<div class="detail-section"><h2>'+esc(person.name||'Фильмография')+'</h2><p class="note">Фильмы и сериалы с участием. Выбери название, чтобы открыть подробную карточку.</p><div class="person-film-list">'+items.map(x=>'<button class="live-result" type="button" data-person-type="'+x.media_type+'" data-person-id="'+x.id+'" style="width:100%;text-align:left;color:inherit;background:transparent;border:0;font:inherit"><span><b>'+esc(x.title||x.name||'Без названия')+'</b><small>'+(x.media_type==='tv'?'Сериал':'Фильм')+' · '+esc((x.release_date||x.first_air_date||'').slice(0,4)||'Год не указан')+(x.character?' · '+esc(x.character):'')+'</small></span></button>').join('')+'</div></div>';
 open(markup);
 detail.querySelectorAll('[data-person-id]').forEach(b=>b.addEventListener('click',()=>location.href='title.html?type='+b.dataset.personType+'&id='+encodeURIComponent(b.dataset.personId)))
}
const enToRu={q:'й',w:'ц',e:'у',r:'к',t:'е',y:'н',u:'г',i:'ш',o:'щ',p:'з','[':'х',']':'ъ',a:'ф',s:'ы',d:'в',f:'а',g:'п',h:'р',j:'о',k:'л',l:'д',';':'ж',"'":'э',z:'я',x:'ч',c:'с',v:'м',b:'и',n:'т',m:'ь',',':'б','.':'ю'}; 
function russianLayout(q){
 const letters=(q.match(/[a-z]/gi)||[]).length;
 if(!letters||/[а-яё]/i.test(q)||/https?:|@/.test(q))return '';
 return Array.from(q).map(ch=>{const low=ch.toLowerCase(),ru=enToRu[low];return ru?(ch===ch.toUpperCase()?ru.toUpperCase():ru):ch}).join('');
}
async function search(q,n){
 const converted=russianLayout(q);
 const normalized=q.toLocaleLowerCase('ru').replace(/ё/g,'е').trim();
 const koreanSubstitute=/подмен|вступительн|daelisuneung|대리수능|the substitute/i.test(normalized);
 const terms=[q];
 if(converted&&converted.toLocaleLowerCase('ru')!==q.toLocaleLowerCase('ru'))terms.push(converted);
 if(koreanSubstitute)terms.push('Daerisuneung','The Substitute','대리수능','Вступительный экзамен');
 msg(koreanSubstitute?'Проверяем варианты названия, включая корейскую дораму…':converted?'Ищем запрос и проверяем русскую раскладку…':'Ищем фильмы, сериалы и актёров…');
 try{
  const params=term=>new URLSearchParams({query:term,language:'ru-RU',include_adult:'false',page:'1'});
  const responses=await Promise.all([...new Set(terms)].map(term=>api('/search/multi?'+params(term)).catch(()=>null)));
  if(n!==seq)return;
  const unpack=d=>(d?.results||[]).filter(x=>x.media_type==='movie'||x.media_type==='tv'||(x.media_type==='person'&&x.profile_path));
  const merged=[],seen=new Set();
  responses.forEach(response=>unpack(response).forEach(item=>{const key=item.media_type+':'+item.id;if(seen.has(key))return;seen.add(key);merged.push(item)}));
  if(koreanSubstitute){
   const korean=merged.filter(x=>x.media_type==='tv'&&(x.origin_country||[]).includes('KR'));
   const rest=merged.filter(x=>!korean.includes(x));
   korean.sort((a,b)=>(b.popularity||0)-(a.popularity||0));
   merged.splice(0,merged.length,...korean,...rest);
  }
  const items=merged.filter(x=>x.media_type==='movie'||x.media_type==='tv'),people=merged.filter(x=>x.media_type==='person');
  panel.innerHTML='';
  if(koreanSubstitute){
   const hint=document.createElement('div');hint.className='live-heading';hint.textContent='Проверены варианты: Daerisuneung · The Substitute · 대리수능 · Вступительный экзамен';panel.appendChild(hint);
   const korean=items.filter(x=>x.media_type==='tv'&&(x.origin_country||[]).includes('KR'));
   if(korean.length){const h=document.createElement('div');h.className='live-heading';h.textContent='Южнокорейские дорамы';panel.appendChild(h);korean.slice(0,8).forEach(addRow)}
   const other=items.filter(x=>!korean.includes(x));
   if(other.length){const h=document.createElement('div');h.className='live-heading';h.textContent='Другие фильмы и сериалы';panel.appendChild(h);other.slice(0,10).forEach(addRow)}
  }else{
   if(converted&&items.length){const hint=document.createElement('div');hint.className='live-heading';hint.textContent='Также проверили русскую раскладку: '+converted;panel.appendChild(hint)}
   if(items.length){const h=document.createElement('div');h.className='live-heading';h.textContent='Фильмы и сериалы';panel.appendChild(h);items.slice(0,12).forEach(addRow)}
  }
  if(people.length){const h=document.createElement('div');h.className='live-heading';h.textContent='Актёры и создатели';panel.appendChild(h);people.slice(0,6).forEach(addRow)}
  if(!items.length&&!people.length){msg(responses.some(Boolean)?'Ничего не найдено. Попробуй другое название.':'Поиск временно недоступен. Попробуй ещё раз.');return}
  panel.classList.add('open')
 }catch(e){if(n===seq)msg('Поиск временно недоступен. Ошибка: '+(e.message||'неизвестная ошибка'))}
}
function discoveryBlock(title,year){const q='"'+title+'"'+(year?' '+year:'')+' смотреть';const sites=[['VK Видео','vk.com/video'],['YouTube','youtube.com'],['Rutube','rutube.ru/video'],['Одноклассники Видео','ok.ru/video'],['Кинопоиск','kinopoisk.ru'],['Иви','ivi.ru'],['Okko','okko.tv'],['Wink','wink.ru'],['КИОН','kion.ru'],['START','start.ru'],['PREMIER','premier.one'],['Amediateka','amediateka.ru'],['Netflix','netflix.com']];const links=sites.map(([name,domain])=>'<a class="btn" style="min-height:36px;padding:0 12px;font-size:12px" href="https://www.google.com/search?q='+encodeURIComponent(q+' site:'+domain)+'" target="_blank" rel="noopener noreferrer">'+esc(name)+' ↗</a>').join('');return '<div class="detail-section"><h3>Поиск на видеоплощадках</h3><p class="note">Ссылки открывают поиск по названию на выбранной площадке. Это результаты поиска, а не подтверждение наличия фильма или прав на публикацию.</p><div style="display:flex;gap:8px;flex-wrap:wrap">'+links+'</div><p class="note" style="margin-top:12px">Перед просмотром проверь канал, правообладателя и доступность в своём регионе. YKTPULSE не размещает и не транслирует видео.</p></div>'}
function providersBlock(data,title,year){const r=data?.results?.RU;const groups=r?[['Подписка',r.flatrate],['Бесплатно',r.free],['С рекламой',r.ads],['Аренда',r.rent],['Покупка',r.buy]]:[];const body=groups.filter(g=>g[1]?.length).map(([name,list])=>'<div style="margin:12px 0"><b>'+name+'</b><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'+list.map(p=>'<span style="display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid #4a3441;border-radius:9px;background:#241923">'+(p.logo_path?'<img src="'+esc(img(p.logo_path))+'" style="width:22px;height:22px;object-fit:contain" alt="">':'')+esc(p.provider_name)+'</span>').join('')+'</div></div>').join('');return '<div class="detail-section"><h3>Где смотреть в России</h3>'+(body||'<p class="note">TMDB не нашла подтверждённые предложения для России. Ниже можно отдельно поискать название на видеоплощадках.</p>')+(r?.link?'<p><a class="btn btn-primary" href="'+esc(r.link)+'" target="_blank" rel="noopener">Открыть варианты просмотра ↗</a></p>':'')+'<p class="note">Данные о подписке, аренде и покупке предоставляются TMDB/JustWatch и могут меняться.</p></div>'+discoveryBlock(title,year)}
async function openTitle(item){const type=item.media_type==='tv'?'tv':'movie';location.href='title.html?type='+type+'&id='+encodeURIComponent(item.id)}

input.addEventListener('input',()=>{clearTimeout(timer);const q=input.value.trim();if(q.length<2){panel.classList.remove('open');return}const n=++seq;timer=setTimeout(()=>search(q,n),350)});
document.addEventListener('click',e=>{if(!e.target.closest('.search-wrap'))panel.classList.remove('open')});
})();