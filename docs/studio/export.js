import {composite} from './render.js'
import {getSource} from './project.js'

export async function exportMovie(item,project,cache,progress,signal) {
  const [lib,source]=await Promise.all([import('../assets/mediabunny-1.66.8.js'),getSource(item,signal)])
  const {Input,BlobSource,ALL_FORMATS,Output,BufferTarget,Mp4OutputFormat,Conversion,CanvasSink}=lib
  const read=blob=>new Input({source:new BlobSource(blob),formats:ALL_FORMATS})
  const input=read(source)
  const videos=[]
  let job
  const abort=()=>job?.cancel().catch(()=>{})
  signal.addEventListener('abort',abort)
  try {
    const assets=new Map(cache)
    for(const part of [...project.slots,...project.layers]){
      if(!part.file?.type.startsWith('video/'))continue
      const feed=read(part.file)
      const row={file:part.file,feed,offset:part.start||0,end:part.end??Infinity}
      videos.push(row)
      const track=await feed.getPrimaryVideoTrack()
      if(!track||!await track.canDecode())throw new Error('替换的视频无法解码，请转为 H.264 MP4 后重试。')
      row.sink=new CanvasSink(track,{poolSize:2})
      row.duration=await feed.computeDuration()
    }
    const target=new BufferTarget()
    const output=new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target})
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d',{alpha:false})
    const track=await input.getPrimaryVideoTrack()
    if(!track||!await track.canDecode())throw new Error('浏览器无法解码这段视频，请使用支持 WebCodecs 的浏览器。')
    const w=await track.getDisplayWidth(),h=await track.getDisplayHeight()
    const scale=Math.min(1,1920/Math.max(w,h))
    const width=canvas.width=Math.max(2,Math.round(w*scale/2)*2)
    const height=canvas.height=Math.max(2,Math.round(h*scale/2)*2)
    const process=async sample=>{
      signal.throwIfAborted()
      const t=sample.timestamp
      for(const v of videos) {
        if(t<v.offset-.0001 || t>=v.end)continue
        const time=Math.max(0,t-v.offset)%v.duration
        if(!v.iter || time<v.last-.0001) {
          await v.iter?.return()
          v.iter=v.sink.canvases()
          v.next=(await v.iter.next()).value
          v.current=v.next
        }
        while(v.next && v.next.timestamp<=time+.00005) {
          v.current=v.next
          v.next=(await v.iter.next()).value
        }
        if(v.current)assets.set(v.file,v.current.canvas)
        v.last=time
      }
      composite(ctx,sample,project,t,assets)
      return canvas
    }
    job=await Conversion.init({
      input,output,tracks:'primary',
      video:{codec:'avc',keyFrameInterval:1,bitrate:9000000,width,height,fit:'fill',
        forceTranscode:true,allowTransformationMetadata:false,process},
      audio:project.sound?{}:{discard:true}
    })
    if(!job.isValid||!job.utilizedTracks.includes(track))throw new Error('此浏览器无法导出 H.264 视频。请用桌面版 Chrome 或 Safari 重试。')
    if(project.sound && await input.getPrimaryAudioTrack() && !job.utilizedTracks.some(t=>t.type==='audio')) {
      throw new Error('原声音轨不兼容，请取消“保留原声”后重试。')
    }
    signal.throwIfAborted()
    job.onProgress=p=>progress(Math.min(.99,p))
    await job.execute()
    signal.throwIfAborted()
    return new Blob([target.buffer],{type:'video/mp4'})
  } finally {
    signal.removeEventListener('abort',abort)
    for (const v of videos){await v.iter?.return().catch(()=>{});v.feed.dispose()}
    input.dispose()
  }
}
