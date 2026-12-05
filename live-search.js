(()=>{
const input=document.getElementById('search'),panel=document.getElementById('liveResults'),modal=document.getElementById('modal'),detail=document.getElementById('detail');
if(!input||!panel)return;
let timer=null,seq=0;
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const show=(title,desc,poster,kind,fn)=>{const n=document.createElement('div');n.className='live-result';n.innerHTML=(poster?'<img src="'+esc(poster)+'" alt="">':'<div style="width:48px;height:68px;background:#243446;border-radius:6px"></div>')+'<div><b>'+esc(title)+'</b><small>'+esc(kind)+' · '+esc(desc)+'</small></div>';n.onclick=fn;panel.appendChild(n)};
const open=(html)=>{detail.innerHTML=html;modal.classList.add('open');panel.classList.remove('open')};
async function wikidata(q,id){
const u='https://www.wikidata.org/w/api.php?action=wbgetentities&ids='+encodeURIComponent(id)+'&props=labels%7Cdescriptions%7Cclaims%7Caliases&languages=ru%7Cen&format=json&origin=*';
const d=await (await fetch(u)).json(),e=d.entities&&d.entities[id];if(!e)return;
const label=e.labels?.ru?.value||e.labels?.en?.value||q;
const desc=e.descriptions?.ru?.value||e.descriptions?.en?.value||'';
const claims=e.claims||{};
const val=p=>claims[p]?.[0]?.mainsnak?.datavalue?.value;
const year=(val('P577')?.time||'').slice(1,5);
const image=val('P18');const poster=image?'https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(image)+'?width=500':'';
const typeIds=(claims.P31||[]).map(x=>x.mainsnak?.datavalue?.value?.id).filter(Boolean);
const type=typeIds.includes('Q11424')?'Фильм':typeIds.includes('Q5398426')?'Телесериал':'Кино';
const ids=[...new Set(['P136','P161','P57'].flatMap(p=>(claims[p]||[]).slice(0,8).map(x=>x.mainsnak?.datavalue?.value?.id).filter(Boolean)))];
let labels={};if(ids.length){try{const x=await (await fetch('https://www.wikidata.org/w/api.php?action=wbgetentities&ids='+ids.join('%7C')+'&props=labels&languages=ru%7Cen&format=json&origin=*')).json();for(const [k,v] of Object.entries(x.entities||{}))labels[k]=v.labels?.ru?.value||v.labels?.en?.value||k}catch{}}
const names=p=>(claims[p]||[]).slice(0,8).map(x=>labels[x.mainsnak?.datavalue?.value?.id]).filter(Boolean);
const genres=names('P136'),actors=names('P161'),director=names('P57');
open('<div class="detail-wide"><div class="detail-top">'+(poster?'<img src="'+esc(poster)+'" alt="">':'')+'<div><div class="eyebrow">'+esc(type)+' · '+esc(year)+'</div><h2>'+esc(label)+'</h2><div class="meta">'+esc(genres.join(' · '))+'</div><p>'+esc(desc||'Описание пока отсутствует в открытой базе.')+'</p>'+(director.length?'<p><b>Режиссёр:</b> '+esc(director.join(', '))+'</p>':'')+(actors.length?'<p><b>В ролях:</b> '+esc(actors.join(', '))+'</p>':'')+'<p class="note">Карточка собрана из открытых данных Wikidata. Это метаданные, не видеопоток.</p></div></div><div class="detail-section"><h3>Просмотр</h3><div class="note">Для встроенного воспроизведения нужен видеопоток или официальный embed, разрешённый правообладателем. Для этой карточки такой источник пока не подключён.</div></div></div>');
}
async function tvmaze(q,id){
const showData=await (await fetch('https://api.tvmaze.com/shows/'+id)).json();
const eps=await (await fetch('https://api.tvmaze.com/shows/'+id+'/episodes')).json();
const grouped={};for(const ep of eps||[]){const s=ep.season||1;(grouped[s]??=[]).push(ep)}
const poster=showData.image?.original||showData.image?.medium||'';
let seasons=Object.entries(grouped).map(([s,list])=>'<details class="season"><summary>Сезон '+s+' · '+list.length+' серий</summary>'+list.map(ep=>'<div class="episode">Серия '+(ep.number||'—')+': '+esc(ep.name||'Без названия')+(ep.airdate?' · '+esc(ep.airdate):'')+'</div>').join('')+'</details>').join('');
const summary=(showData.summary||'').replace(/<[^>]*>/g,' ');
open('<div class="detail-wide"><div class="detail-top">'+(poster?'<img src="'+esc(poster)+'" alt="">':'')+'<div><div class="eyebrow">СЕРИАЛ · '+esc((showData.premiered||'').slice(0,4))+'</div><h2>'+esc(showData.name)+'</h2><div class="meta">'+esc((showData.genres||[]).join(' · '))+(showData.rating?.average?' · ★ '+showData.rating.average:'')+'</div><p>'+esc(summary)+'</p><p class="note">Источник метаданных: TVmaze</p></div></div><div class="detail-section"><h3>Сезоны и серии</h3><div class="season-list">'+(seasons||'Список серий пока недоступен')+'</div></div><div class="detail-section"><h3>Просмотр</h3><div class="note">Встроенное воспроизведение появится для источников, которые разрешают официальный embed или прямую трансляцию. TVmaze предоставляет сведения о сериале, но не видео.</div></div></div>');
}
async function search(q,my){
panel.innerHTML='<div class="live-empty">Ищем в открытых базах…</div>';panel.classList.add('open');
const results=[];
try{const d=await (await fetch('https://api.tvmaze.com/search/shows?q='+encodeURIComponent(q))).json();for(const x of d.slice(0,6)){const s=x.show;results.push({kind:'tv',id:s.id,title:s.name,desc:(s.premiered||'').slice(0,4)+' · '+(s.genres||[]).join(', '),poster:s.image?.medium||''})}}catch{}
try{const u='https://www.wikidata.org/w/api.php?action=wbsearchentities&search='+encodeURIComponent(q)+'&language=ru&uselang=ru&type=item&limit=10&format=json&origin=*';const d=await (await fetch(u)).json();for(const x of d.search||[]){results.push({kind:'wiki',id:x.id,title:x.label,desc:x.description||'Открытая база Wikidata',poster:''})}}catch{}
if(my!==seq)return;
panel.innerHTML='';if(!results.length){panel.innerHTML='<div class="live-empty">Ничего не найдено. Попробуй другое название.</div>';return}
panel.innerHTML='<div class="live-heading">Внешний поиск · '+results.length+' результатов</div>';
for(const x of results){show(x.title,x.desc,x.poster,x.kind==='tv'?'Сериал · TVmaze':'Wikidata',()=>{if(x.kind==='tv')tvmaze(q,x.id).catch(()=>{});else wikidata(q,x.id).catch(()=>{})})}
}
input.addEventListener('input',()=>{clearTimeout(timer);const q=input.value.trim();if(q.length<2){panel.classList.remove('open');return}const my=++seq;timer=setTimeout(()=>search(q,my),450)});
document.addEventListener('click',e=>{if(!e.target.closest('.search-wrap'))panel.classList.remove('open')});
input.addEventListener('keydown',e=>{if(e.key==='Escape')panel.classList.remove('open')});
})();