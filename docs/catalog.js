import {parseName} from './util.js'
import {unpack} from './studio/project.js'

export async function fetchJSON(file) {
  const res=await fetch(file,{cache:'no-cache'})
  if(!res.ok)throw new Error('未能读取 '+file)
  return res.json()
}

export async function uploaded(onlyId) {
  let list=await fetchJSON('uploads.json')
  if(onlyId)list=list.filter(row=>'upload-'+row.path===onlyId)
  const records=await Promise.allSettled(list.map(async({filename,path,date})=>{
    const original=path.split('/').map(encodeURIComponent).join('/')
    const id='upload-'+path
    if(/\.mshelf$/i.test(filename)) {
      const res=await fetch(original)
      if(!res.ok)throw new Error('工程读取失败')
      const item=await unpack(await res.blob())
      const url=URL.createObjectURL(item.file)
      const ext=item.file.type==='video/webm'?'webm':'mp4'
      return {...item,id,date,filename:item.title+'-预览.'+ext,size:item.file.size,preview:url+'#t=0.05',original:url}
    }
    return {...parseName(filename),filename,id,date,tags:[],preview:original+'#t=0.05',original}
  }))
  const items=records.filter(r=>r.status==='fulfilled').map(r=>r.value)
  items.failed=records.length-items.length
  return items
}
