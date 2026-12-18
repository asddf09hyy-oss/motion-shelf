import {$,$$,esc,icon,tell} from '../util.js'
import {fetchJSON,uploaded} from '../catalog.js'
import {readLocal} from '../editor.js'
import {composite,newProject,emptySlot,windowBox,nameBoxes,frameAt,captions,windows,clamp,stamp} from './render.js'
import {download,draft,getSource,pack} from './project.js'
import {exportMovie} from './export.js'
import {setupLayers} from './layers.js'

for(const tag of $$('i[data-icon]'))tag.outerHTML=icon(tag.dataset.icon)
const video=document.createElement('video'),scene=$('#scene'),ctx=scene.getContext('2d',{alpha:false})
const cache=new Map(),undo=[],redo=[]
let item,project,initial,duration,fps,layerTools,shownSlot=-1,isOriginal=false,onLayers=false,muted=false
let historyGroup='',time=0,saveTimer,revision=0,saved=0,working=false,ready=false
const clickButton=(label,symbol,extra='')=>`<button class="icon-btn" title="${label}" aria-label="${label}" ${extra}>${icon(symbol)}</button>`
function one(element,name){
  return new Promise((resolve,reject)=>{
    const finish=e=>{
      element.removeEventListener(name,finish)
      element.removeEventListener('error',finish)
      if(e.type==='error')reject(new Error('媒体读取失败，请检查格式或网络。'))
      else resolve()
    }
    element.addEventListener(name,finish)
    element.addEventListener('error',finish)
  })
}
async function loadVideo(v,src){
  v.playsInline=true
  v.preload='auto'
  const wait=one(v,'loadeddata')
  v.src=src
  v.load()
  await wait
}
async function move(v,t){
  const position=clamp(t,0,v.duration-.001)
  if(Math.abs(v.currentTime-position)<.00001 && !v.seeking)return
  const waited=one(v,'seeked')
  v.currentTime=position
  await waited
}
function offscreen(w,h){
  const c=document.createElement('canvas')
  c.width=w
  c.height=h
  return c
}
async function loadFile(file){
  if(!file||cache.has(file))return
  const url=URL.createObjectURL(file)
  try {
    let image
    if(file.type.startsWith('video/') || /\.(mov|webm|mp4|m4v)$/i.test(file.name)) {
      image=document.createElement('video')
      image.muted=image.loop=true
      await loadVideo(image,url)
      if(!image.videoWidth||!Number.isFinite(image.duration)) throw new Error('无法播放此视频。')
      image.addEventListener('seeked',()=>{if(ready&&video.paused)paint()})
    } else if(/^image\/(png|jpeg|webp|avif)$/i.test(file.type)) {
      image=new Image()
      image.src=url
      await image.decode()
      URL.revokeObjectURL(url)
    } else throw new Error('请选择 JPG、PNG、WebP、AVIF 或可播放的视频。')
    cache.set(file,image)
  } catch(e){URL.revokeObjectURL(url);throw e}
}
function clone(p){
  return {...p,slots:p.slots.map(s=>({...s})),names:[...p.names],captions:[...p.captions],
    layers:p.layers.map(l=>({...l,keys:l.keys.map(k=>({...k}))}))}
}
function historyButtons(){
  $('#undo').disabled=!undo.length
  $('#redo').disabled=!redo.length
}
function begin(group=''){
  if(!group||historyGroup!==group){
    undo.push(clone(project))
    if(undo.length>50)undo.shift()
    redo.length=0
    historyButtons()
  }
  historyGroup=group
  compare(false)
}
function changed() {
  ++revision
  $('#status').textContent='正在保存…'
  clearTimeout(saveTimer)
  saveTimer=setTimeout(()=>save(),450)
  draw()
}
async function save(manual=false) {
  const at=revision
  clearTimeout(saveTimer)
  try{
    await draft(item.id,clone(project))
    saved=Math.max(saved,at)
    if(at===revision)$('#status').innerHTML=icon('Check')+'已保存到本机'
    if(manual)tell('已保存草稿，下次用同一浏览器打开即可继续编辑。')
    return true
  }catch{
    $('#status').textContent='未保存，请下载工程'
    if(manual)tell('本机存储不可用，请下载工程备份。')
    return false
  }
}
function restore(p) {
  pause()
  historyGroup=''
  project=clone(p)
  shownSlot=-1
  compare(false)
  historyButtons()
  renderFields()
  layerTools.refresh()
  syncSound()
  syncMedia()
  changed()
}
function undoOrRedo(a,b) {
  if(!a.length||working)return
  b.push(clone(project))
  restore(a.pop())
}
$('#undo').onclick=()=>undoOrRedo(undo,redo)
$('#redo').onclick=()=>undoOrRedo(redo,undo)
$('#save-project').onclick=()=>save(true)
$('#revert').onclick=()=>{pause();$('#revert-check').returnValue='';$('#revert-check').showModal()}
$('#revert-check').onclose=e=>{
  if(e.target.returnValue==='ok'){begin();restore(initial);tell('已还原模板，可撤销')}
}
function flush(){if(ready&&revision>saved)save()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
window.addEventListener('pagehide',flush)
window.addEventListener('beforeunload',e=>{if(working){e.preventDefault();e.returnValue=true}})
$('.back').onclick=async e=>{
  if(!ready || saved===revision || e.ctrlKey||e.metaKey)return
  e.preventDefault()
  if(await save() || confirm('草稿尚未保存。仍然要离开吗？'))location.href='./'
}

let pick
function choose(action) {
  pause()
  pick=action
  $('#picker').value=''
  $('#picker').click()
}
async function selectFile(file,action) {
  if(!file)return
  try {
    await loadFile(file)
    action(file)
    syncMedia()
    draw()
  } catch(e){tell(e.message||'无法读取素材。')}
}
$('#picker').onchange=e=>selectFile(e.target.files[0],pick)
function syncSound(){
  video.muted=muted||!project.sound
  $('#mute').innerHTML=icon(video.muted?'VolumeX':'Volume2')
  $('#mute').title=video.muted?'开启原声预览':'预览静音'
  $('#mute').setAttribute('aria-label',$('#mute').title)
  $('#sound').checked=project.sound
}
function syncMedia() {
  const running=new Set()
  for(const part of [...project.slots,...project.layers]) {
    const img=cache.get(part.file)
    if(!(img instanceof HTMLVideoElement))continue
    running.add(img)
    const target=Math.max(0,time-(part.start||0))%img.duration
    if(Math.abs(img.currentTime-target)>(video.paused?.004:.09))img.currentTime=target
    const active=!video.paused&&!part.hidden&&time>=(part.start||0)&&time<(part.end??Infinity)
    if(active && img.paused)img.play().catch(()=>{})
    if(!active && !img.paused)img.pause()
  }
  for(const v of cache.values())if(v instanceof HTMLVideoElement&&!running.has(v))v.pause()
}
function paint(){
  if(video.readyState<2 || !project)return
  composite(ctx,video,project,time,cache,isOriginal)
}
function draw() {
  paint()
  $('#time').textContent=stamp(time)
  $('#frame').textContent='第 '+(Math.floor(time*fps+.0001)+1)+' 帧'
  $('#scrubber').value=time
  $('#needle').style.left=(100*time/duration)+'%'
  $$('#cue-track [data-index]').forEach(b=>{
    const [a,z]=captions[Number(b.dataset.index)]
    b.classList.toggle('current',frameAt(time)>=a && frameAt(time)<z)
  })
  layerTools?.position()
}
function pause() {
  video.pause()
  if(project)syncMedia()
}
function seek(t) {
  pause()
  time=clamp(t,0,Math.max(0,duration-.001))
  video.currentTime=time
  syncMedia()
  draw()
}
function compare(original) {
  isOriginal=original
  $('#compare').setAttribute('aria-pressed',original)
  $('#compare span').textContent=original?'返回编辑':'查看原片'
  $('.source-tip').hidden=!original
  draw()
}
function toggle(){
  if(!ready)return
  if(video.paused) {
    if(time>duration-.015)video.currentTime=0
    video.play().catch(()=>tell('播放失败，请再次点击播放。'))
  } else pause()
}
function step(n){
  seek((Math.floor(time*fps+.0001)+n+.0001)/fps)
}
let handle
function playTick(_now,meta){
  if(video.paused)return
  time=meta?.mediaTime??video.currentTime
  syncMedia()
  draw()
  nextTick()
}
function nextTick(){
  handle=video.requestVideoFrameCallback ? video.requestVideoFrameCallback(playTick) : requestAnimationFrame(playTick)
}
video.onplay=()=>{
  $('#play').innerHTML=icon('Pause')
  $('#play').title='暂停 (空格)'
  $('#play').setAttribute('aria-label','暂停')
  syncMedia()
  nextTick()
}
video.onpause=()=>{
  if(video.cancelVideoFrameCallback)video.cancelVideoFrameCallback(handle)
  else cancelAnimationFrame(handle)
  $('#play').innerHTML=icon('Play')
  $('#play').title='播放 (空格)'
  $('#play').setAttribute('aria-label','播放')
  syncMedia()
  draw()
}
video.onseeked=()=>{if(ready)draw()}
$('#play').onclick=toggle
$('#next').onclick=()=>step(1)
$('#prev').onclick=()=>step(-1)
$('#scrubber').oninput=e=>seek(+e.target.value)
$('#mute').onclick=()=>{
  if(!project.sound){begin();project.sound=true;muted=false;changed()}
  else muted=!muted
  syncSound()
}
$('#sound').onchange=e=>{begin();project.sound=e.target.checked;muted=false;syncSound();changed()}
$('#loop').onclick=e=>{video.loop=!video.loop;e.currentTarget.setAttribute('aria-pressed',video.loop)}
$('#compare').onclick=()=>compare(!isOriginal)
$('#full').onclick=async()=>{
  const el=$('.preview')
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else if(el.classList.contains('immersive'))el.classList.remove('immersive')
    else await el.requestFullscreen()
  }catch{el.classList.toggle('immersive')}
}
document.addEventListener('keydown',e=>{
  if(!ready||$('dialog[open]')||e.target.matches('input:not([type=range]),textarea,select'))return
  if(e.metaKey||e.ctrlKey) {
    if(e.key.toLowerCase()==='z')$('#'+(e.shiftKey?'redo':'undo')).click()
    else if(e.key.toLowerCase()==='s')save(true)
    else return
  }else if(e.key===' ')toggle()
  else if(e.key==='ArrowLeft'||e.key==='ArrowRight')step(e.key==='ArrowLeft'?-1:1)
  else if(e.key==='Escape')$('.preview').classList.remove('immersive')
  else return
  e.preventDefault()
})

async function makeStrip(){
  const sample=document.createElement('video')
  sample.muted=true
  try{
    await loadVideo(sample,video.src)
    for(const [i,c] of $$('#shots canvas').entries()){
      await move(sample,(i+.5)/12*duration)
      c.getContext('2d').drawImage(sample,0,0,c.width,c.height)
    }
  }catch{ /* Timeline is still interactive if thumbnail decoding is unavailable. */ }
  finally{sample.removeAttribute('src');sample.load()}
}
function buildTimeline(){
  $('#duration').textContent=stamp(duration)
  $('#scrubber').max=duration
  const step=duration<=9?1:Math.ceil(duration/8)
  for(let i=0;i<duration;i+=step){
    const s=document.createElement('span')
    s.textContent=i+'s'
    s.style.left=100*i/duration+'%'
    $('#ticks').append(s)
  }
  for(let i=0;i<12;i++)$('#shots').append(offscreen(160,90))
  makeStrip()
}
function selectCaption(i){
  if(onLayers)setTab(false)
  if(i<0)return
  const input=$('#caption-'+i)
  input.focus({preventScroll:true})
  input.select()
  input.scrollIntoView({block:'nearest'})
}
function cueTrack(){
  if(onLayers){layerTools.track();return}
  $('#second-track').innerHTML=icon('Type')+'<span>字幕</span>'
  const line=$('#cue-track')
  line.replaceChildren()
  captions.forEach(([a,b],i)=>{
    const btn=document.createElement('button')
    btn.dataset.index=i
    btn.style.left=(a/202*100)+'%'
    btn.style.width=((b-a)/202*100)+'%'
    btn.textContent=project.captions[i]||'空白'
    btn.onclick=()=>selectCaption(i)
    line.append(btn)
  })
}
function setTab(custom) {
  onLayers=custom || !project.split
  $('#replace-tab').setAttribute('aria-pressed',!onLayers)
  $('#layer-tab').setAttribute('aria-pressed',onLayers)
  $('#replace-panel').hidden=onLayers
  $('#layer-panel').hidden=!onLayers
  $('.panel-scroll').scrollTop=0
  cueTrack()
  draw()
}
$('#replace-tab').onclick=()=>setTab(false)
$('#layer-tab').onclick=()=>setTab(true)
function editSlot(index,file) {
  begin()
  project.slots[index]={...emptySlot(),file}
  shownSlot=file?index:-1
  renderSlots()
  if(index!==1&&time>5)seek(1.4)
  changed()
}
function cropControls(part,onUpdate){
  const div=document.createElement('div')
  div.className='crop'
  div.innerHTML=`<div class="fit"><span>画面适配</span><button data-fit="cover">填满</button><button data-fit="contain">完整</button></div>
    ${[['zoom','缩放'],['x','水平'],['y','垂直']].map(([k,n])=>`<label><span>${n}</span><input type="range" min="${k==='zoom'?1:0}" max="${k==='zoom'?4:100}" step="${k==='zoom'?.01:1}" value="${part[k]}" data-key="${k}"><output></output></label>`).join('')}`
  function values(){
    $$('[data-fit]',div).forEach(b=>b.setAttribute('aria-pressed',b.dataset.fit===part.fit))
    $$('input',div).forEach(range=>range.nextElementSibling.value=Math.round(range.value*(range.dataset.key==='zoom'?100:1))+'%')
  }
  $$('[data-fit]',div).forEach(b=>b.onclick=()=>{begin();part.fit=b.dataset.fit;values();onUpdate?.();changed()})
  $$('input',div).forEach(range=>{
    range.oninput=()=>{begin('crop-'+range.dataset.key);part[range.dataset.key]=+range.value;values();onUpdate?.();changed()}
    range.onchange=()=>historyGroup=''
  })
  values()
  return div
}
function renderSlots(){
  const slots=$('.slots')
  slots.replaceChildren()
  for(const [i,slot] of project.slots.entries()) {
    const box=document.createElement('div')
    const label=windows[i]+'画面'
    box.className='slot'
    box.innerHTML=`<button class="thumb" title="替换${label}" aria-label="替换${label}">
        <canvas width="288" height="162"></canvas><span>${icon('ImagePlus')}</span></button>
      <div><button class="slot-name">${label}</button>
      ${slot.file?clickButton('还原'+label,'RotateCcw') : ''}</div>`
    const c=$('canvas',box),brush=c.getContext('2d')
    const media=cache.get(slot.file)
    if(media)brush.drawImage(media,0,0,c.width,c.height)
    else {
      const {x,y,w,h}=windowBox(i,35)
      brush.drawImage(cache.get('still'),x,y,w,h,0,0,c.width,c.height)
    }
    const button=$('.thumb',box)
    box.classList.toggle('selected',i===shownSlot)
    const action=file=>{pause();editSlot(i,file)}
    button.onclick=()=>choose(action)
    button.ondragover=e=>{e.preventDefault();box.classList.add('over')}
    button.ondragleave=()=>box.classList.remove('over')
    button.ondrop=e=>{e.preventDefault();box.classList.remove('over');selectFile(e.dataTransfer.files[0],action)}
    $('.slot-name',box).onclick=()=>{
      if(slot.file){shownSlot=shownSlot===i?-1:i;renderSlots()}
      else button.click()
    }
    if(slot.file)$('.icon-btn',box).onclick=()=>action(null)
    slots.append(box)
  }
  const target=$('#crop-tools')
  target.hidden=shownSlot<0
  target.replaceChildren()
  if(!target.hidden)target.append(cropControls(project.slots[shownSlot]))
}
function field(id,label,value,max,preview,onValue){
  const wrap=document.createElement('label')
  wrap.innerHTML=`<span>${label}</span><input id="${id}" aria-label="${label}" maxlength="${max}" type="text" autocomplete="off" spellcheck="false" placeholder="留空隐藏">`
  const el=$('input',wrap)
  el.value=value
  el.onfocus=()=>{compare(false);preview()}
  el.onblur=()=>historyGroup=''
  el.oninput=()=>{
    begin(id)
    onValue(el.value)
    changed()
  }
  return wrap
}
function renderFields(){
  if(!project.split)return
  renderSlots()
  $('#names').replaceChildren(...windows.map((label,i)=>
    field('speaker-'+i,label,project.names[i],24,()=>{
      pause()
      if(time<1 || time>=4.8)seek(1.4)
    },v=>project.names[i]=v)))
  $('#captions').replaceChildren(...captions.map(([start,end],i)=>
    field('caption-'+i,stamp(start/30),project.captions[i],58,()=>{
      pause()
      if(frameAt(time)<start || frameAt(time)>=end)seek((start+1)/30)
    },v=>{project.captions[i]=v;cueTrack()})))
  $('#keyword').replaceChildren(field('title-words','00:04.97',project.keyword,4,()=>{
    pause()
    if(time<5.23||time>6.05)seek(5.37)
  },v=>project.keyword=v))
  if(!onLayers)cueTrack()
}
scene.onclick=e=>{
  if(onLayers||isOriginal){toggle();return}
  const frame=frameAt(time),rect=scene.getBoundingClientRect()
  const x=(e.clientX-rect.left)/rect.width*1920,y=(e.clientY-rect.top)/rect.height*1080
  if(y>=910&&y<=978){selectCaption(captions.findIndex(([a,b])=>frame>=a&&frame<b));return}
  if(frame>=11&&frame<=164) {
    const i=nameBoxes.findIndex(([cx,cy,w])=>Math.abs(cx-x)<w*.65&&Math.abs(cy-y)<35)
    if(i>=0){$('#speaker-'+i).focus();return}
  }
  if(frame>=149&&frame<=186) {
    const box=windowBox(1,frame)
    if(x>box.x+.17*box.w && x<box.x+.9*box.w && y>box.y && y<box.y+box.h*.34){$('#title-words').focus();return}
  }
  for(const i of [1,0,2]){
    const b=windowBox(i,frame)
    if(b.alpha>0 && x>b.x && x<b.x+b.w && y>b.y && y<b.y+b.h){choose(file=>editSlot(i,file));return}
  }
  toggle()
}
async function measureRate(item) {
  const {Input,ALL_FORMATS,BlobSource,UrlSource}=await import('../assets/mediabunny-1.66.8.js')
  const blob=item.templateFile || item.file
  const source=blob?new BlobSource(blob):new UrlSource(new URL(item.preview,location.href))
  const input=new Input({formats:ALL_FORMATS,source})
  try {
    const track=await input.getPrimaryVideoTrack()
    if(!track)return
    const {averagePacketRate:rate}=await track.computePacketStats(100)
    if(rate>=1 && rate<=500)return Math.round(rate*1000)/1000
  }finally{input.dispose()}
}
function metadata(){
  return scene.width+' × '+scene.height+(item.fps?'　·　'+item.fps+' fps':'')
}
function registerExport(){
  let mode,abort,downloadable
  const dialog=$('#export'), run=$('#run-job'), cancel=$('#cancel-job'), message=$('#job-message')
  const progress=n=>{
    $('#progress progress').value=n
    $('#progress span').textContent=Math.round(n*100)+'%'
  }
  function open(kind){
    pause()
    compare(false)
    mode=kind
    downloadable=null
    $('#export-title').textContent=mode==='movie'?'导出视频':'下载可编辑工程'
    $('#job-name').textContent=item.title
    $('#job-info').textContent=mode==='movie'?'MP4 · '+metadata()+' · '+stamp(duration):'MotionShelf · .mshelf'
    const poster=$('#still')
    poster.width=320
    poster.height=320*scene.height/scene.width
    poster.getContext('2d').drawImage(scene,0,0,poster.width,poster.height)
    message.textContent=kind==='movie'?
      (project.sound?'保留底片原声。':'视频将静音导出。')+'替换素材仅使用画面。请保持页面打开，导出在本机完成。':
      '工程包含本次编辑所用的底片、替换素材和图层。到模板库的“本机添加”中选取此文件即可继续编辑。请妥善保管。'
    $('#progress').hidden=true
    run.hidden=false
    run.textContent=kind==='movie'?'开始导出':'下载工程'
    cancel.textContent='取消'
    $('#export-sound').checked=project.sound
    $('#export-choice').hidden=kind!=='movie'
    if(!dialog.open)dialog.showModal()
  }
  cancel.onclick=$('#dismiss').onclick=()=>{
    if(working)abort.abort()
    else dialog.close()
  }
  dialog.oncancel=e=>{if(working){e.preventDefault();abort.abort()}}
  dialog.onclose=()=>{downloadable=null}
  run.onclick=async()=>{
    const filename=item.title.replace(/[\\/:*?"<>|]/g,'_')+(mode==='movie'?'-编辑版.mp4':'.mshelf')
    if(downloadable){download(downloadable,filename);return}
    working=true
    abort=new AbortController()
    run.hidden=true
    $('#export-choice').hidden=true
    $('#progress').hidden=false
    progress(0)
    message.textContent=mode==='movie'?'正在逐帧生成视频…':'正在整理素材和图层…'
    try{
      if(mode==='movie')downloadable=await exportMovie(item,project,cache,progress,abort.signal)
      else {
        const source=await getSource(item,abort.signal)
        let rendered=null
        try {
          rendered=await exportMovie({...item,templateFile:source},project,cache,progress,abort.signal)
        }catch(e){
          abort.signal.throwIfAborted()
          // Backup remains possible even on browsers without a compatible encoder.
          console.warn('工程将使用底片作为预览',e)
        }
        downloadable=pack(item,source,project,rendered)
      }
      abort.signal.throwIfAborted()
      progress(1)
      download(downloadable,filename)
      message.textContent='已生成「'+filename+'」，请在浏览器下载记录中查看。'
      run.textContent='再次下载'
      cancel.textContent='完成'
    }catch(err){
      downloadable=null
      if(abort.signal.aborted){dialog.close();tell('已取消导出')}
      else{
        console.error(err)
        message.textContent='生成失败。'+err.message
        run.textContent='重试'
      }
    }finally{working=false;run.hidden=false;$('#progress').hidden=true}
  }
  $('#backup').onclick=()=>open('project')
  $('#export-sound').onchange=e=>{
    $('#sound').checked=e.target.checked
    $('#sound').dispatchEvent(new Event('change'))
    open('movie')
  }
  $('#render').onclick=()=>open('movie')
  $('#backup').disabled=$('#render').disabled=false
}
async function start() {
  const id=new URLSearchParams(location.search).get('id')||'horizontal-multi-window'
  const source=id.startsWith('upload-')?uploaded(id):id.startsWith('local-')||/^[a-f0-9]{8}-/.test(id)?readLocal():fetchJSON('library.json')
  item=(await source).find(i=>i.id===id)
  if(!item)throw new Error('没有找到该模板。本机模板需在原来的浏览器中打开。')
  document.title=item.title+' · MotionShelf'
  $('#project-title').textContent=item.title
  initial=item.blueprint||newProject(item.motion==='split-trio-v1')
  const savedDraft=await draft(id).catch(()=>null)
  project=clone(savedDraft||initial)
  video.loop=true
  video.muted=true
  await Promise.all([loadVideo(video,item.templateFile?URL.createObjectURL(item.templateFile):item.preview), ...[...initial.layers,...initial.slots,...project.layers,...project.slots].map(s=>loadFile(s.file))])
  duration=video.duration
  if(!Number.isFinite(duration)||!video.videoWidth)throw new Error('无法读取视频时长，请换成 H.264 MP4 后重试。')
  fps=item.fps||30
  if(!item.fps) {
    measureRate(item).then(rate=>{
      if(!rate)return
      fps=item.fps=rate
      $('.technical').textContent=metadata()
      if(ready)draw()
    }).catch(()=>{})
  }
  const k=Math.min(1,1920/Math.max(video.videoWidth,video.videoHeight))
  scene.width=Math.max(2,Math.round(video.videoWidth*k/2)*2)
  scene.height=Math.max(2,Math.round(video.videoHeight*k/2)*2)
  $('.board').style.setProperty('--aspect',scene.width/scene.height)
  $('.technical').textContent=metadata()
  if(project.split){
    for(const [name,start] of [['clean',148.25/30],['still',1.4]]){
      await move(video,start)
      const c=offscreen(1920,1080)
      c.getContext('2d').drawImage(video,0,0,1920,1080)
      cache.set(name,c)
    }
    scene.title='点击窗口替换素材，点击字幕或署名修改文字'
  }else{
    $('#replace-tab').hidden=true
    onLayers=true
  }
  time=video.currentTime
  syncSound()
  syncMedia()
  layerTools=setupLayers({state:()=>project,now:()=>time,active:()=>onLayers&&!isOriginal,playing:()=>!video.paused,
    duration,choose,selectFile,cropControls,begin,changed,seek,pause,draw,endGroup:()=>historyGroup=''})
  renderFields()
  layerTools.refresh()
  buildTimeline()
  setTab(onLayers)
  registerExport()
  $('#status').innerHTML=savedDraft ? icon('Check')+'已恢复本机草稿' : '修改自动存到本机'
  $('.studio-load').hidden=true
  $('.desk').hidden=false
  ready=true
  draw()
}
start().catch(e=>{
  console.error(e)
  $('#status').textContent=''
  $('.studio-load').innerHTML='<p>'+esc(e.message)+'</p><a class="btn secondary" href="./">返回模板库</a>'
})
