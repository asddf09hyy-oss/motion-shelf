import {$,$$,esc,icon,tell} from '../util.js'
import {emptySlot,coords,putKey,within,stamp,clamp} from './render.js'

export function setupLayers(api){
  const {state,now,active,playing,duration,choose,selectFile,cropControls,begin,changed,seek,pause,draw,endGroup}=api
  const selection=$('#selection'), scene=$('#scene'), side=$('#layer-controls'), stack=$('#stack')
  let index=state().layers.length-1
  const current=()=>state().layers[index]
  const label=l=>l.type==='text'?(l.text||'文字图层'):(l.file?.name||'画面图层')
  const visible=l=>l && !l.hidden && within(l,now())
  const timeAt=t=>Math.round(t*10000)/10000
  function add(type,file=null){
    pause()
    if(state().layers.length>=250)return tell('每个工程最多支持 250 个自定义图层。')
    begin()
    const isText=type==='text'
    const layer={...emptySlot(),type,file,text:isText?'输入新文字':'',background:isText?'#151515':'',
      color:'#ffffff',radius:0,hidden:false,locked:false,start:0,end:duration,
      keys:[{t:0,x:isText?.23:.25,y:isText?.823:.25,w:isText?.54:.5,h:isText?.092:.5,opacity:1}]}
    state().layers.push(layer)
    index=state().layers.length-1
    refresh()
    changed()
    if(isText){$('#layer-text').focus();$('#layer-text').select()}
  }
  $('#add-text').onclick=()=>add('text')
  $('#add-media').onclick=()=>choose(file=>add('media',file))
  const panel=$('#layer-panel')
  panel.ondragover=e=>e.preventDefault()
  panel.ondrop=e=>{e.preventDefault();selectFile(e.dataTransfer.files[0],file=>add('media',file))}
  function select(i){
    pause()
    index=i
    const l=current()
    if(!within(l,now()))seek(l.start)
    refresh()
    draw()
  }
  function stackList(){
    stack.replaceChildren()
    state().layers.forEach((layer,i)=>{
      const row=document.createElement('div')
      row.className='stack-row'
      row.classList.toggle('selected',index===i)
      row.innerHTML=`<button class="pick-layer">${icon(layer.type==='text'?'Type':'Image')}<span>${esc(label(layer))}</span>${layer.locked?icon('Lock'):''}</button>
        <button class="icon-btn" aria-label="${layer.hidden?'显示':'隐藏'}图层">${icon(layer.hidden?'EyeOff':'Eye')}</button>`
      $('.pick-layer',row).onclick=()=>select(i)
      $('.icon-btn',row).onclick=()=>{
        begin()
        layer.hidden=!layer.hidden
        stackList()
        changed()
      }
      stack.prepend(row)
    })
  }
  function position(){
    const layer=current()
    selection.hidden=!active()||!visible(layer)||playing()
    if(!selection.hidden){
      const p=coords(layer,now())
      Object.assign(selection.style,{left:p.x*100+'%',top:p.y*100+'%',width:p.w*100+'%',height:p.h*100+'%'})
      selection.classList.toggle('fixed',layer.locked)
      if($('#opacity')) {
        $('#opacity').value=Math.round(p.opacity*100)
        $('#opacity-value').textContent=Math.round(p.opacity*100)+'%'
      }
    }
    if($('#key') && layer){
      const exists=layer.keys.some(k=>Math.abs(k.t-now())<.001)
      $('#key').disabled=layer.locked||!visible(layer)||(exists&&layer.keys.length===1)
      $('#key span').textContent=exists?'移除关键帧':'添加关键帧'
    }
  }
  function track(){
    if(!active())return
    const line=$('#cue-track')
    line.replaceChildren()
    $('#second-track').innerHTML=icon('Diamond')+'<span>图层</span>'
    const layer=current()
    if(!layer){
      line.innerHTML='<span class="track-note">添加文字、图片或视频后，在这里查看它的时间范围</span>'
      return
    }
    const bar=document.createElement('button')
    bar.className='layer-bar'
    bar.textContent=label(layer)
    bar.style.left=100*layer.start/duration+'%'
    bar.style.width=100*(layer.end-layer.start)/duration+'%'
    bar.onclick=e=>{
      const rect=line.getBoundingClientRect()
      seek((e.clientX-rect.left)/rect.width*duration)
    }
    line.append(bar)
    for(const k of layer.keys){
      const dot=document.createElement('button')
      dot.title=stamp(k.t)
      dot.setAttribute('aria-label','查看关键帧 '+dot.title)
      dot.className='key-dot'
      dot.style.left=100*k.t/duration+'%'
      dot.onclick=()=>seek(k.t)
      line.append(dot)
    }
  }
  function keys(){
    const layer=current()
    if(!layer||!$('#points'))return
    $('#points').innerHTML=layer.keys.map((k,i)=>`<button data-key="${i}">${icon('Diamond')}${stamp(k.t)}</button>`).join('')
    $$('#points button').forEach(b=>b.onclick=()=>seek(layer.keys[b.dataset.key].t))
    track()
    position()
  }
  function refresh(){
    index=Math.min(index,state().layers.length-1)
    if(index<0&&state().layers.length)index=state().layers.length-1
    const l=current()
    stackList()
    if(!l) {
      side.innerHTML=`<section class="layer-hint">${icon('Layers')}<h2>标出可替换的内容</h2>
        <p>选择文字或画面，将图层拖到原视频中要替换的位置。用底色遮住原有文字。</p>
        <p>需要跟随运动时，移动时间轴，在不同时间调整替换框。锁定后，下次只需换字或换图。</p>
        <p>普通视频已合成，不会自动分出文字和图片。</p></section>`
      track()
      position()
      return
    }
    side.innerHTML=`<section>
      <div class="section-title">
        <h2>${l.type==='text'?'文字内容':'画面素材'}</h2><div class="spacer"></div>
        <button id="delete-layer" title="删除图层" aria-label="删除图层">${icon('Trash2')}</button>
      </div>
      ${l.type==='text' ? `<textarea id="layer-text" aria-label="图层文字" maxlength="300" rows="2" placeholder="输入文字">${esc(l.text)}</textarea>
        <div class="color-row"><label>文字颜色<input type="color" value="${l.color}" id="ink"></label>
        <label><input type="checkbox" id="filled" ${l.background?'checked':''}>底色<input id="mat" type="color" value="${l.background||'#151515'}"></label></div>` :
        '<button class="btn secondary" id="swap-layer">'+icon('ImagePlus')+'替换素材</button>'}
      <div class="section-title lock-row"><h2>位置与时间</h2><button class="lock-toggle" aria-pressed="${l.locked}">${icon(l.locked?'Lock':'LockOpen')}${l.locked?'已锁定动效':'锁定动效'}</button></div>
      <fieldset ${l.locked?'disabled':''}>
        <div class="in-out">
          <label>开始（秒）<input type="number" min="0" max="${duration}" step=".01" id="start-sec" value="${+l.start.toFixed(3)}"></label>
          <label>结束（秒）<input type="number" min="0" max="${duration}" step=".01" id="end-sec" value="${+l.end.toFixed(3)}"></label>
        </div>
        <div class="crop">
          <label>圆角<input id="radius" type="range" min="0" max="180" step="1" value="${l.radius}"><output>${l.radius}</output></label>
          <label>透明度<input id="opacity" type="range" min="0" max="100" value="100"><output id="opacity-value"></output></label>
        </div>
        <button id="key" class="btn secondary">${icon('DiamondPlus')}<span>添加关键帧</span></button>
      </fieldset>
      <div id="points"></div>
      <p class="tool-note">${l.locked?'位置、大小和时间已锁定。可以放心替换内容。':'拖动选框移动图层，拖动角点缩放。单个关键帧时全程固定。要做运动，先在下一个时间点添加关键帧，再调整画面。'}</p>
    </section>`
    const title=$('#layer-text')
    if(title){
      title.oninput=()=>{begin('words-'+index);l.text=title.value;stackList();track();changed()}
      title.onblur=endGroup
      const color=()=>{
        begin('paint-'+index)
        l.color=$('#ink').value
        l.background=$('#filled').checked?$('#mat').value:''
        changed()
      }
      for(const el of $$('.color-row input')){el.oninput=color;el.onchange=endGroup}
    } else {
      $('#swap-layer').onclick=()=>choose(file=>{begin();l.file=file;refresh();changed()})
      $('#swap-layer').after(cropControls(l))
    }
    $('#delete-layer').onclick=()=>{
      begin()
      state().layers.splice(index,1)
      refresh()
      changed()
    }
    $('.lock-toggle').onclick=()=>{begin();l.locked=!l.locked;refresh();changed()}
    for(const id of ['start','end']){
      $('#'+id+'-sec').onchange=e=>{
        const value=Number(e.currentTarget.value)
        if(!Number.isFinite(value))return refresh()
        begin()
        if(id==='start')l.start=clamp(value,0,Math.max(0,l.end-.02))
        else l.end=clamp(value,Math.min(duration,l.start+.02),duration)
        e.target.value=+l[id].toFixed(3)
        if(!within(l,now()))seek(l.start)
        track()
        changed()
      }
    }
    $('#key').onclick=()=>{
      const t=timeAt(now()),i=l.keys.findIndex(k=>Math.abs(k.t-t)<.001)
      if(i>=0&&l.keys.length===1)return
      begin()
      if(i>=0)l.keys.splice(i,1)
      else putKey(l,coords(l,t))
      keys()
      changed()
    }
    $('#radius').oninput=e=>{
      begin('radius')
      l.radius=+e.target.value
      e.target.nextElementSibling.value=l.radius
      changed()
    }
    $('#opacity').oninput=e=>{
      begin('opacity')
      const p=coords(l,l.keys.length===1?l.keys[0].t:timeAt(now()))
      p.opacity=+e.target.value/100
      putKey(l,p)
      keys()
      changed()
    }
    $('#radius').onchange=$('#opacity').onchange=endGroup
    keys()
  }
  selection.onpointerdown=e=>{
    const l=current()
    if(!l||l.locked)return
    e.stopPropagation()
    e.preventDefault()
    pause()
    const corner=e.target.dataset.corner
    const bounds=scene.getBoundingClientRect(),x=e.clientX,y=e.clientY
    const old=coords(l,timeAt(now())),t=l.keys.length===1?l.keys[0].t:old.t
    let started=false
    selection.setPointerCapture(e.pointerId)
    selection.onpointermove=ev=>{
      if(!started){begin();started=true}
      const dx=(ev.clientX-x)/bounds.width,dy=(ev.clientY-y)/bounds.height
      const p={...old,t}
      if(corner){
        if(corner[1]==='l'){p.x=clamp(p.x+dx,0,p.x+p.w-.025);p.w+=old.x-p.x}
        else p.w=clamp(p.w+dx,.025,1-p.x)
        if(corner[0]==='t'){p.y=clamp(p.y+dy,0,p.y+p.h-.025);p.h+=old.y-p.y}
        else p.h=clamp(p.h+dy,.025,1-p.y)
      }else{
        p.x=clamp(p.x+dx,0,1-p.w)
        p.y=clamp(p.y+dy,0,1-p.h)
      }
      putKey(l,p)
      changed()
    }
    selection.onlostpointercapture=()=>{
      selection.onpointermove=null
      keys()
    }
  }
  scene.addEventListener('click',e=>{
    if(!active())return
    const b=scene.getBoundingClientRect()
    const x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height
    const i=state().layers.findLastIndex(l=>{
      const p=coords(l,now())
      return visible(l)&&x>=p.x&&x<=p.x+p.w&&y>=p.y&&y<=p.y+p.h
    })
    if(i>=0){e.stopImmediatePropagation();select(i)}
  },true)
  return {position,track,refresh}
}
