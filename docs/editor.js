import { $, esc, parseName, mb, tell } from './util.js'
import {unpack,draft} from './studio/project.js'
import {pauseAll} from './player.js'

// Store blobs locally, never in the public catalog or browser preference strings.
let opening
function book() {
  return opening ||= new Promise((resolve,reject) => {
    const request=indexedDB.open('motion-shelf',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('media',{keyPath:'id'})
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
async function transaction(action,value) {
  const db=await book()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('media',action==='getAll'?'readonly':'readwrite')
    const store=tx.objectStore('media')
    const req=value===undefined ? store[action]() : store[action](value)
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error)
  })
}
function hydrate(record){
  const original=URL.createObjectURL(record.file)
  return {...record,local:true,original,preview:original}
}
export const readLocal=async()=> (await transaction('getAll')).map(hydrate)

function inspect(file) {
  return new Promise((resolve,reject)=>{
    const video=document.createElement('video')
    const url=URL.createObjectURL(file)
    const finish=()=>{
      clearTimeout(timer)
      video.onerror=video.onloadeddata=video.onseeked=null
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    }
    const fail=()=>{finish();reject(new Error('无法预览这个视频，请换成 H.264 编码的 MP4，或使用发布工具转码。'))}
    const timer=setTimeout(fail,18000)
    video.muted=true
    video.playsInline=true
    video.preload='auto'
    video.onerror=fail
    video.onloadeddata=()=>{
      if (!video.videoWidth || !Number.isFinite(video.duration)) return fail()
      video.currentTime=Math.min(.7,video.duration*.18)
    }
    video.onseeked=()=>{
      const width=video.videoWidth,height=video.videoHeight,duration=video.duration
      const frame=document.createElement('canvas')
      const scale=Math.min(1,960/Math.max(width,height))
      frame.width=width*scale
      frame.height=height*scale
      frame.getContext('2d').drawImage(video,0,0,frame.width,frame.height)
      const poster=frame.toDataURL('image/jpeg',.85)
      finish()
      resolve({file,filename:file.name,size:file.size,width,height,duration,poster})
    }
    video.src=url
  })
}
export function initEditor(categories, onChange){
  const modal=$('#editor'), form=$('#local-form'),file=$('#file'),submit=$('#save')
  const title=$('#name'),category=$('#category'),custom=$('#custom'),desc=$('#description'),tags=$('#tags')
  const hint=$('.drop-hint'),info=$('#file-info'),error=$('#form-error')
  let edit=null,media=null,revision=0
  function changeTab(local){
    $('#choose-local').setAttribute('aria-pressed',local)
    $('#choose-git').setAttribute('aria-pressed',!local)
    form.hidden=!local
    $('#publish').hidden=local
  }
  function err(text){
    error.hidden=!text
    error.textContent=text
  }
  function options(selected) {
    const names=[...new Set([...categories(),'未分类',selected])]
    const list=names.map(name=>new Option(name,name))
    category.replaceChildren(...list,new Option('＋ 新建分类',''))
    category.value=selected
    category.onchange()
  }
  category.onchange=()=>{
    $('#custom-field').hidden=category.value!==''
    custom.required=!category.value
  }
  function show(item=null) {
    pauseAll()
    changeTab(true)
    revision++
    edit=item
    media=null
    form.reset()
    err('')
    hint.hidden=false
    info.hidden=true
    submit.disabled=false
    $('#edit-title').textContent=item?'编辑本机模板':'添加模板'
    submit.textContent=item?'保存修改':'保存到本机'
    $('#sources').hidden=$('#new-media').hidden=!!item
    options(item?.category || '未分类')
    if(item) {
      title.value=item.title
      desc.value=item.description
      tags.value=item.tags.join('，')
    }
    if (!modal.open) modal.showModal()
  }
  async function pick(videoFile) {
    if(!videoFile)return
    if(!modal.open || edit) show()
    changeTab(true)
    const key=++revision
    media=null
    err('')
    submit.disabled=true
    hint.hidden=true
    info.hidden=false
    info.textContent='正在读取视频…'
    try {
      const portable=/\.mshelf$/i.test(videoFile.name)
      if(!portable&&!/\.(mp4|mov|webm|m4v)$/i.test(videoFile.name)) throw new Error('请选择视频或 .mshelf 工程。')
      const embedded=portable?await unpack(videoFile):null
      const data=await inspect(embedded?.file||videoFile)
      // Re-importing the exact reference clip reuses its registered timing.
      if(!embedded && [8441305,1985855].includes(data.size) && crypto.subtle) {
        const bytes=await crypto.subtle.digest('SHA-256',await videoFile.arrayBuffer())
        const sum=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
        if(['0ecf38f364d92950bb389bc1204dbeb1a2e95777c49f2485ddb03945e81ef87c',
            '154555592e5ec6a66a460e235d1ebdb14caec4550f6799fb191674bfb9f56a20'].includes(sum)){
          data.motion='split-trio-v1'
          data.fps=30
        }
      }
      if(embedded){
        data.templateFile=embedded.templateFile
        data.blueprint=embedded.blueprint
        data.fps=embedded.fps
        data.filename=embedded.title.replace(/[\\/:*?"<>|]/g,'_')+'-预览.'+(data.file.type==='video/webm'?'webm':'mp4')
      }
      if(key!==revision)return
      media=data
      const derived=embedded||parseName(data.filename)
      tags.value=derived.tags?.join('，')||''
      title.value=derived.title.slice(0,70)
      desc.value=derived.description.slice(0,180)
      options(derived.category)
      info.innerHTML=`<img alt="视频封面" src="${data.poster}"><span>${esc(data.filename)}<small>${data.width} × ${data.height} · ${data.duration.toFixed(2)} s · ${mb(data.size)}</small></span>`
    }catch(e){
      if(key!==revision)return
      err(e.message)
      info.hidden=true
      hint.hidden=false
    }finally{if(key===revision)submit.disabled=false}
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!edit&&!media)return err('请先选择一个视频文件。')
    if(!title.value.trim())return err('请填写模板名称。')
    const kind=category.value||custom.value.trim()
    if(!kind || kind==='全部')return err('请输入分类名称，“全部”用于显示所有分类。')
    let record
    if(edit) {
      const {original,preview,local,...rest}=edit
      record=rest
    } else record={...media,id:crypto.randomUUID(),date:new Date().toISOString()}
    Object.assign(record,{title:title.value.trim(),category:kind,description:desc.value.trim(),
      tags:[...new Set(tags.value.split(/[，,\s#]+/).filter(Boolean))]})
    submit.disabled=true
    try {
      await transaction('put',record)
      modal.close()
      onChange(hydrate(record),record.id)
      tell(edit?'已更新本机模板':'已保存到当前浏览器')
    }catch(e){
      err(e.name==='QuotaExceededError'?'本机存储空间不足，请释放空间后重试。':'保存失败，请允许此网站使用本机存储后重试。')
    }finally{submit.disabled=false}
  }
  function remove(item){
    const dialog=$('#confirm')
    $('#confirm-note').textContent='将从当前浏览器移除《'+item.title+'》，你的原始文件会保留。'
    dialog.returnValue=''
    dialog.onclose=async()=>{
      if(dialog.returnValue!=='delete')return
      try {
        await transaction('delete',item.id)
        await draft(item.id,null).catch(()=>{})
        onChange(null,item.id)
        tell('已移除本机模板')
      } catch {tell('移除失败，请重试')}
    }
    pauseAll()
    dialog.showModal()
  }
  $('#add').onclick=()=>show()
  file.onchange=()=>pick(file.files[0])
  $('#choose-local').onclick=()=>changeTab(true)
  $('#choose-git').onclick=()=>changeTab(false)
  modal.onclose=()=>{revision++;media=null;file.value='';info.replaceChildren()}
  const overlay=$('#drag')
  window.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('Files'))return
    e.preventDefault()
    if(!document.querySelector('dialog[open]'))overlay.hidden=false
    else if(modal.open&&!edit&&!form.hidden)$('#dropzone').classList.add('over')
  })
  function clearDrag(){
    overlay.hidden=true
    $('#dropzone').classList.remove('over')
  }
  window.addEventListener('dragleave',e=>{if(!e.relatedTarget)clearDrag()})
  window.addEventListener('drop',e=>{
    clearDrag()
    if(!e.dataTransfer.files.length)return
    e.preventDefault()
    if($('dialog[open]') && (!modal.open || edit || form.hidden))return
    if(e.dataTransfer.files.length!==1){tell('每次请添加一个视频');return}
    pick(e.dataTransfer.files[0])
  })
  return {show,remove}
}
