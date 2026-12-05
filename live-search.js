(()=>{
'use strict';
const input=document.getElementById('search'),panel=document.getElementById('liveResults');
const modal=document.getElementById('modal'),detail=document.getElementById('detail');
if(!input||!panel||!modal||!detail)return;
let timer=0,requestNo=0;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cleanHtml=v=>String(v||'').replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const imgUrl=x=>x?.image?.medium||x?.image?.original||'';
function resultRow({title,subtitle,poster,kind,action}){
 const row=document.createElement('button');row.type='button';row.className='live-result';row.style.cssText='width:100%;text-align:left;color:inherit;background:transparent;border:0;font:inherit';
 row.innerHTML=(poster?'<img loading="lazy" src="'+esc(poster)+'" alt="">':'<div style="width:48px;height:68px;flex:none;background:#243446;border-radius:6px"></div>')+'<span><b>'+esc(title)+'</b><small>'+esc(kind)+' · '+esc(subtitle)+'</small></span>';
 row.addEventListener('click',action);panel.appendChild(row);
}
function showPanelMessage(message){panel.innerHTML='<div class="live-empty">'+esc(message)+'</div>';panel.classList.add('open')}
function openDetail(markup){detail.innerHTML=markup;modal.classList.add('open');panel.classList.remove('open')}
function closeDetail(){modal.classList.remove('open')}
document.getElementById('close')?.addEventListener('click',closeDetail);
modal.addEventListener('click',e=>{if(e.target===modal)closeDetail()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.classList.remove('open');closeDetail()}});
const iaSearch=async q=>{
 const params=new URLSearchParams({q:'mediatype:movies AND title:('+q.replace(/[():"]/g,' ') +')',fl:'identifier,title,year,description,creator,licenseurl,downloads',rows:'8',page:'1',output:'json'});
 const data=await fetch('https://archive.org/advancedsearch.php?'+params).then(r=>{if(!r.ok)throw Error('Internet Archive search unavailable');return r.json()});
 return (data.response?.docs||[]).map(x=>({...x,kind:'archive'}));
};
const tvSearch=async q=>{
 const data=await fetch('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(q)).then(r=>{if(!r.ok)throw Error('TVmaze unavailable');return r.json()});
 return data.slice(0,7).map(x=>({kind:'tv',id:x.show.id,title:x.show.name,year:(x.show.premiered||'').slice(0,4),poster:imgUrl(x.show),genres:x.show.genres||[],summary:cleanHtml(x.show.summary),rating:x.show.rating?.average}));
};
const wikiSearch=async q=>{
 const url='https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbsearchentities',search:q,language:'ru',uselang:'ru',type:'item',limit:'8',format:'json',origin:'*'});
 const data=await fetch(url).then(r=>{if(!r.ok)throw Error('Wikidata unavailable');return r.json()});
 return (data.search||[]).map(x=>({kind:'wiki',id:x.id,title:x.label,year:'',summary:x.description||'Открытая база Wikidata'}));
};
async function runSearch(q,seq){
 showPanelMessage('Ищем фильмы и сериалы в нескольких открытых базах…');
 const settled=await Promise.allSettled([iaSearch(q),tvSearch(q),wikiSearch(q)]);
 if(seq!==requestNo)return;
 const results=settled.flatMap(x=>x.status==='fulfilled'?x.value:[]);
 const unique=new Set(),filtered=[];
 for(const x of results){const key=(x.kind==='archive'?'ia:'+x.identifier:x.kind+':'+x.id);if(!unique.has(key)){unique.add(key);filtered.push(x)}}
 panel.innerHTML='';
 if(!filtered.length){showPanelMessage('Ничего не найдено. Попробуй оригинальное название или другой вариант написания.');return}
 const groups=[['Фильмы для просмотра','archive'],['Сериалы','tv'],['Другие результаты каталога','wiki']];
 for(const [heading,kind] of groups){const items=filtered.filter(x=>x.kind===kind);if(!items.length)continue;const h=document.createElement('div');h.className='live-heading';h.textContent=heading;panel.appendChild(h);
  for(const x of items){const isIA=x.kind==='archive';resultRow({title:x.title||x.identifier,subtitle:[x.year,x.creator].filter(Boolean).join(' · ')||x.summary||'Открытые метаданные',poster:x.poster||'',kind:isIA?'Internet Archive · проверка лицензии':x.kind==='tv'?'TVmaze':'Wikidata',action:()=>isIA?openArchive(x).catch(err=>openDetail('<div class="detail-wide"><h2>'+esc(x.title)+'</h2><p>'+esc(err.message)+'</p></div>')):x.kind==='tv'?openTV(x).catch(()=>{}):openWiki(x).catch(()=>{})})}
 }
 panel.classList.add('open');
}
async function openArchive(item){
 openDetail('<div class="detail-wide"><p>Проверяем сведения о правах и доступные видеофайлы…</p></div>');
 const data=await fetch('https://archive.org/metadata/'+encodeURIComponent(item.identifier)).then(r=>{if(!r.ok)throw Error('Не удалось получить метаданные Internet Archive');return r.json()});
 const meta=data.metadata||{},license=String(meta.licenseurl||item.licenseurl||'').toLowerCase();
 const allowed=license.includes('publicdomain')||license.includes('creativecommons.org/publicdomain')||license.includes('creativecommons.org/licenses/by')||license.includes('creativecommons.org/licenses/zero')||license.includes('creativecommons.org/licenses/by-sa');
 const files=(data.files||[]).filter(f=>f.name&&!f.name.endsWith('_thumb.jpg')&&/\.(mp4|webm|ogv|ogg)$/i.test(f.name)&&!f.private);
 const preferred=files.find(f=>/\.mp4$/i.test(f.name))||files.find(f=>/\.webm$/i.test(f.name))||files.find(f=>/\.(ogv|ogg)$/i.test(f.name));
 const poster=(data.files||[]).find(f=>/^__ia_thumb\.jpg$/i.test(f.name)||/^(cover|itemimage)\.(jpg|jpeg|png)$/i.test(f.name));
 const posterUrl=poster?'https://archive.org/download/'+encodeURIComponent(item.identifier)+'/'+encodeURIComponent(poster.name):'';
 const title=meta.title||item.title||item.identifier,description=cleanHtml(meta.description||item.description||'Описание не предоставлено.');
 const rights=license?'<p class="note">Лицензия: <a href="'+esc(meta.licenseurl||item.licenseurl)+'" target="_blank" rel="noopener">'+esc(meta.licenseurl||item.licenseurl)+'</a></p>':'<p class="note">Лицензия не указана в метаданных записи.</p>';
 let player='';
 if(allowed&&preferred){const url='https://archive.org/download/'+encodeURIComponent(item.identifier)+'/'+preferred.name.split('/').map(encodeURIComponent).join('/');player='<div class="detail-section"><h3>Воспроизведение</h3><video controls playsinline preload="metadata" style="width:100%;max-height:65vh;background:#000;border-radius:12px" poster="'+esc(posterUrl)+'"><source src="'+esc(url)+'" type="'+(preferred.name.toLowerCase().endsWith('.mp4')?'video/mp4':preferred.name.toLowerCase().endsWith('.webm')?'video/webm':'video/ogg')+'">Ваш браузер не поддерживает встроенное видео.</video><p class="note">Видео загружается с Internet Archive. YKTPULSE не хранит копию файла.</p></div>'}
 else player='<div class="detail-section"><h3>Воспроизведение</h3><p class="note">'+(allowed?'В записи не найден совместимый видеофайл.':'Не удалось подтвердить разрешающую лицензию, поэтому встроенное воспроизведение для этой записи отключено.')+'</p></div>';
 openDetail('<div class="detail-wide"><div class="detail-top">'+(posterUrl?'<img src="'+esc(posterUrl)+'" alt="">':'')+'<div><div class="eyebrow">ФИЛЬМ · INTERNET ARCHIVE</div><h2>'+esc(title)+'</h2><p>'+esc(description)+'</p><p class="note">Год: '+esc(meta.year||item.year||'не указан')+' · '+esc(meta.creator||item.creator||'автор не указан')+'</p>'+rights+'<p class="note">Источник: <a href="https://archive.org/details/'+encodeURIComponent(item.identifier)+'" target="_blank" rel="noopener">страница записи в Internet Archive</a></p></div></div>'+player+'</div>');
}
async function openTV(item){
 const [show,episodes]=await Promise.all([fetch('https://api.tvmaze.com/shows/'+item.id).then(r=>r.json()),fetch('https://api.tvmaze.com/shows/'+item.id+'/episodes').then(r=>r.json())]);
 const seasons={};for(const ep of episodes||[])(seasons[ep.season||1]??=[]).push(ep);
 const seasonHtml=Object.entries(seasons).map(([num,list])=>'<details class="season"><summary>Сезон '+esc(num)+' · '+list.length+' серий</summary>'+list.map(ep=>'<div class="episode">Серия '+esc(ep.number||'—')+': '+esc(ep.name||'Без названия')+(ep.airdate?' · '+esc(ep.airdate):'')+'</div>').join('')+'</details>').join('');
 openDetail('<div class="detail-wide"><div class="detail-top">'+(imgUrl(show)?'<img src="'+esc(show.image.original||show.image.medium)+'" alt="">':'')+'<div><div class="eyebrow">СЕРИАЛ · '+esc((show.premiered||'').slice(0,4))+'</div><h2>'+esc(show.name)+'</h2><div class="meta">'+esc((show.genres||[]).join(' · '))+(show.rating?.average?' · ★ '+show.rating.average:'')+'</div><p>'+esc(cleanHtml(show.summary))+'</p><p class="note">Метаданные и список серий: TVmaze</p></div></div><div class="detail-section"><h3>Сезоны и серии</h3><div class="season-list">'+(seasonHtml||'Список серий не опубликован')+'</div></div><div class="detail-section"><h3>Просмотр</h3><p class="note">TVmaze предоставляет сведения о сериале, но не видеопоток. Встроенный плеер включается только для источников с разрешённым официальным embed или открытой лицензией.</p></div></div>');
}
async function openWiki(item){
 const url='https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:item.id,props:'labels|descriptions|claims',languages:'ru|en',format:'json',origin:'*'});
 const data=await fetch(url).then(r=>r.json()),entity=data.entities?.[item.id];if(!entity)throw Error('Карточка недоступна');
 const claims=entity.claims||{},label=entity.labels?.ru?.value||entity.labels?.en?.value||item.title,desc=entity.descriptions?.ru?.value||entity.descriptions?.en?.value||item.summary||'Описание отсутствует';
 const image=claims.P18?.[0]?.mainsnak?.datavalue?.value;const poster=image?'https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(image)+'?width=500':'';
 const year=(claims.P577?.[0]?.mainsnak?.datavalue?.value?.time||'').slice(1,5);
 const typeIds=(claims.P31||[]).map(x=>x.mainsnak?.datavalue?.value?.id);const kind=typeIds.includes('Q11424')?'ФИЛЬМ':typeIds.includes('Q5398426')?'СЕРИАЛ':'КИНО';
 openDetail('<div class="detail-wide"><div class="detail-top">'+(poster?'<img src="'+esc(poster)+'" alt="">':'')+'<div><div class="eyebrow">'+kind+' · '+esc(year)+'</div><h2>'+esc(label)+'</h2><p>'+esc(desc)+'</p><p class="note">Метаданные: Wikidata. Видеофайл для этой записи не найден среди проверенных открытых источников.</p><div class="actions"><a class="btn" href="https://www.wikidata.org/wiki/'+esc(item.id)+'" target="_blank" rel="noopener">Карточка Wikidata</a></div></div></div><div class="detail-section"><h3>Просмотр</h3><p class="note">Плеер доступен для фильмов с подтверждённой открытой лицензией. Для этой карточки подходящий видеопоток пока не найден.</p></div></div>');
}
input.addEventListener('input',()=>{clearTimeout(timer);const q=input.value.trim();if(q.length<2){panel.classList.remove('open');return}const seq=++requestNo;timer=setTimeout(()=>runSearch(q,seq).catch(()=>showPanelMessage('Не удалось выполнить поиск. Попробуй ещё раз позже.')),500)});
document.addEventListener('click',e=>{if(!e.target.closest('.search-wrap'))panel.classList.remove('open')});
})();