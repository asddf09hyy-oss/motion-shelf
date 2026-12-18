import {newProject} from './render.js'
let db,opened
function connection() {
  return db ||= new Promise((resolve,reject)=>{
    const req=indexedDB.open('motionshelf-projects',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('drafts')
    req.onsuccess=()=>resolve(opened=req.result)
    req.onerror=()=>reject(req.error)
  })
}
export async function draft(id,project) {
  const store=opened||await connection()
  return new Promise((resolve,reject)=>{
    const tx=store.transaction('drafts',project===undefined?'readonly':'readwrite')
    const table=tx.objectStore('drafts')
    const req=project===undefined ? table.get(id) : project===null ? table.delete(id) : table.put(project,id)
    tx.oncomplete=()=>resolve(req.result)
    if(project!==undefined)tx.commit?.()
    tx.onabort=()=>reject(tx.error)
  })
}
export function download(blob,name) {
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(blob)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),120000)
}
export async function getSource(item,signal){
  if(item.templateFile)return item.templateFile
  if(item.file)return item.file
  const response=await fetch(item.preview,{signal})
  if(!response.ok)throw new Error('无法读取原视频，请刷新页面重试。')
  return response.blob()
}

// .mshelf is a length-prefixed UTF-8 JSON header followed by the source and
// replacement blobs. Files are read as slices, with no base64 or executable code.
const magic='MotionShelf/1\n'
const maxHeader=4*1024*1024
function mediaType(f) {
  if(/^video\/(mp4|webm|quicktime|x-m4v)$|^image\/(jpeg|webp|png|avif)$/i.test(f.type))return f.type
  if(/\.webm$/i.test(f.name))return 'video/webm'
  if(/\.mov$/i.test(f.name))return 'video/quicktime'
  return 'video/mp4'
}
export function pack(item,source,project,rendered) {
  const files=[source]
  const ref=part=>{
    const {file,...rest}=part
    const index=file?files.push(file)-1:null
    return {...rest,file:index}
  }
  const state={...project,slots:project.slots.map(ref),layers:project.layers.map(ref)}
  const preview=rendered?files.push(rendered)-1:0
  const meta={preview,title:item.title,category:item.category,description:item.description,tags:item.tags,fps:item.fps}
  const header=new TextEncoder().encode(JSON.stringify({meta,state,files:files.map(f=>({name:f.name||'source.mp4',type:mediaType(f),size:f.size}))}))
  if(header.length>maxHeader)throw new Error('工程说明过大，请减少图层或关键帧。')
  const prefix=new Uint8Array(4)
  new DataView(prefix.buffer).setUint32(0,header.length)
  return new Blob([magic,prefix,header,...files],{type:'application/octet-stream'})
}
function assert(ok) {
  if(!ok)throw new Error('工程文件不完整或版本不支持，请使用 MotionShelf 导出的 .mshelf 文件。')
}
const validText=(s,len=2000)=>typeof s==='string' && s.length<=len
const inRange=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
export async function unpack(blob) {
  const head=await blob.slice(0,magic.length+4).arrayBuffer()
  assert(head.byteLength===magic.length+4 && new TextDecoder().decode(head.slice(0,magic.length))===magic)
  const n=new DataView(head).getUint32(magic.length)
  let offset=magic.length+4+n
  assert(n>1 && n<=maxHeader && offset<blob.size)
  const {meta,state,files}=JSON.parse(await blob.slice(magic.length+4,offset).text())
  assert(validText(meta.title,150)&&validText(meta.category,40)&&validText(meta.description))
  assert(Array.isArray(meta.tags)&&meta.tags.every(t=>validText(t,128)))
  assert(Array.isArray(files)&&files.length>0&&files.length<=260)
  const media=files.map(({size,name,type},i)=>{
    assert(Number.isSafeInteger(size)&&size>0&&validText(name,500)&&validText(type,100))
    assert(/^(video\/(mp4|quicktime|webm|x-m4v)|image\/(png|webp|jpeg|avif|gif))$/i.test(type)||(!i&&['application/octet-stream',''].includes(type)))
    const file=new File([blob.slice(offset,offset+size)],name,{type:type||'video/mp4'})
    offset+=size
    return file
  })
  assert(offset===blob.size && !media[0].type.startsWith('image/'))
  const data=newProject(!!state.split)
  for(const k of ['names','captions']) {
    assert(Array.isArray(state[k]) && state[k].length===data[k].length && state[k].every(s=>validText(s)))
    data[k]=state[k]
  }
  assert(validText(state.keyword,24))
  data.keyword=state.keyword
  data.sound=!!state.sound
  function slot(o) {
    assert(o.file===null || Number.isInteger(o.file)&&o.file>0&&o.file<media.length)
    assert(['cover','contain'].includes(o.fit) && inRange(o.x,0,100)&&inRange(o.y,0,100)&&inRange(o.zoom,1,4))
    return {file:media[o.file]||null,x:o.x,y:o.y,fit:o.fit,zoom:o.zoom}
  }
  assert(Array.isArray(state.slots)&&state.slots.length===3)
  data.slots=state.slots.map(slot)
  assert(Array.isArray(state.layers)&&state.layers.length<=250)
  data.layers=state.layers.map(l=>{
    assert(l.type==='text'||l.type==='media')
    assert(validText(l.text)&&/^#[0-9a-f]{6}$/i.test(l.color)&&(!l.background||/^#[0-9a-f]{6}$/i.test(l.background)))
    assert(inRange(l.start,0,1e7)&&inRange(l.end,l.start,1e7)&&inRange(l.radius,0,540))
    assert(Array.isArray(l.keys)&&l.keys.length>0)
    const keys=l.keys.map(({t,x,y,w,h,opacity})=>{
      assert(inRange(t,0,1e7)&&inRange(x,0,1)&&inRange(y,0,1)&&inRange(w,.001,1)&&inRange(h,.001,1)&&inRange(opacity,0,1))
      return {t,x,y,w,h,opacity}
    }).sort((a,b)=>a.t-b.t)
    return {...slot(l),type:l.type,keys,text:l.text,color:l.color,background:l.background||'',radius:l.radius,hidden:!!l.hidden,locked:!!l.locked,start:l.start,end:l.end}
  })
  const preview=meta.preview||0
  assert(Number.isInteger(preview) && media[preview] && !media[preview].type.startsWith('image/'))
  return {file:media[preview],templateFile:media[0],blueprint:data,title:meta.title,category:meta.category,description:meta.description,
    tags:meta.tags,fps:inRange(meta.fps,1,500)?meta.fps:null}
}
