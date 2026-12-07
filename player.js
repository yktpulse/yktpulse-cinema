(()=>{'use strict';
const video=document.getElementById('video'),form=document.getElementById('sourceForm'),urlInput=document.getElementById('sourceUrl'),subtitleInput=document.getElementById('subtitleUrl'),titleInput=document.getElementById('titleInput'),fileInput=document.getElementById('localFile'),placeholder=document.getElementById('placeholder'),status=document.getElementById('playerStatus'),title=document.getElementById('videoTitle'),error=document.getElementById('error'),stopBtn=document.getElementById('stopBtn');
let hls=null,objectUrl=null;
const safeText=v=>String(v||'').slice(0,180);
function clear(preserveObjectUrl=false){if(hls){hls.destroy();hls=null}video.pause();video.removeAttribute('src');video.querySelectorAll('track').forEach(x=>x.remove());video.load();if(objectUrl&&!preserveObjectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null}}
function fail(message){error.textContent=message;status.textContent='ОШИБКА'}
function addSubtitle(url){if(!url)return;try{const u=new URL(url);if(u.protocol!=='https:')throw Error();const track=document.createElement('track');track.kind='subtitles';track.label='Субтитры';track.srclang='ru';track.src=u.href;track.default=true;video.appendChild(track)}catch(e){error.textContent='Ссылка на субтитры должна начинаться с https://'}}
function openSource({src,title:label='',poster='',subtitles=''}={}){
 error.textContent='';if(!src){fail('Не передан адрес видео.');return false}
 let u;try{u=new URL(src,location.href)}catch(e){fail('Некорректный адрес видео.');return false}
 if(!['https:','blob:'].includes(u.protocol)){fail('Разрешены только HTTPS-ссылки и локальные видеофайлы.');return false}
 clear(u.protocol==='blob:');title.textContent=safeText(label)||'Видео';video.poster=poster&&/^https:\/\//.test(poster)?poster:'';placeholder.hidden=true;status.textContent='ЗАГРУЗКА';
 if(subtitles)addSubtitle(subtitles);
 const isHls=/\.m3u8(?:$|\?)/i.test(u.href);
 video.onloadedmetadata=()=>{status.textContent='ГОТОВ К ПРОСМОТРУ'};
 video.onplaying=()=>{status.textContent='ВОСПРОИЗВЕДЕНИЕ'};
 video.onerror=()=>fail('Браузер не смог открыть видео. Формат может не поддерживаться или источник запрещает внешнее воспроизведение.');
 if(isHls&&video.canPlayType('application/vnd.apple.mpegurl')){video.src=u.href;video.load()}
 else if(isHls&&window.Hls&&Hls.isSupported()){
  hls=new Hls({enableWorker:true,lowLatencyMode:false});hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail('Поток не удалось воспроизвести. Проверь доступность источника и CORS.')});hls.loadSource(u.href);hls.attachMedia(video);
 }else if(isHls){fail('Этот браузер не поддерживает HLS-потоки.');return false}
 else{video.src=u.href;video.load()}
 return true
}
window.YKTPULSEPlayer={open:openSource,stop:()=>{clear();placeholder.hidden=false;title.textContent='Ничего не воспроизводится';status.textContent='ПЛЕЕР ГОТОВ'}};
form.addEventListener('submit',e=>{e.preventDefault();const src=urlInput.value.trim();if(!src){fail('Вставь прямую ссылку на видео.');return}openSource({src,title:titleInput.value,subtitles:subtitleInput.value.trim()})});
fileInput.addEventListener('change',()=>{const file=fileInput.files?.[0];if(!file)return;clear();objectUrl=URL.createObjectURL(file);titleInput.value=file.name;openSource({src:objectUrl,title:file.name});});
stopBtn.addEventListener('click',()=>{window.YKTPULSEPlayer.stop();urlInput.value='';subtitleInput.value='';fileInput.value='';error.textContent=''});
const params=new URLSearchParams(location.search);if(params.has('src')){urlInput.value=params.get('src');titleInput.value=params.get('title')||'';subtitleInput.value=params.get('subtitles')||'';openSource({src:urlInput.value,title:titleInput.value,poster:params.get('poster')||'',subtitles:subtitleInput.value})}
})();