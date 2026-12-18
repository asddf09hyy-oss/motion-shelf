// The reference layout is measured on the 1920 × 1080, 30 fps preview.
// Unmodified pixels (including animated borders, arrows and the background) come
// directly from the video. Both the editor and export use this same compositor.
export const captions = [
  [0,30,'而且不止一位UP主',370],
  [30,83,'这三位UP主不同的领域',462],
  [83,122,'都用了这个办法',310],
  [122,169,'那根据南门老师介绍',397],
  [169,202,'这样操作的优点是快速而且高效',621]
]
export const names = ['@记录生活的蛋黄派','@南门录像厅','@含亮老师']
export const windows = ['左侧','中间','右侧']
export const keyword = '画面节奏'
export const emptySlot = () => ({file:null, fit:'cover', x:50, y:50, zoom:1})
export const newProject = split => ({
  split, names:[...names], captions:captions.map(c=>c[2]), keyword,
  slots:windows.map(emptySlot), layers:[], sound:true
})
export const clamp = (n,lo,hi) => Math.max(lo,Math.min(n,hi))
export const two = v => String(v).padStart(2,'0')
export const stamp = t => {
  const n=Math.round(t*100)
  return two(Math.floor(n/6000))+':'+two(Math.floor(n/100)%60)+'.'+two(n%100)
}
export const nameBoxes = [[337,774,235,33,26],[970,794,206,41,32],[1582,766,153,36,26]]
const zoomX = [618,599,575,549,549,522,495,468,444,421,421,401,383,368,355,345,345,337,332,329,328]
const zoomY = [349,338,325,311,311,295,280,265,252,239,239,228,218,209,202,197,197,192,189,188,187]
const leftAlpha = [1,1,1,.875,.75,.75,.625,.5,.375,.25,.125,.125,0]
const rightAlpha = [1,.9,.8,.7,.6,.6,.5,.4,.3,.2,.1,.1,0]
export const frameAt = t => clamp(Math.floor(30*t+.0005),0,201)
export function windowBox(n, frame) {
  const i=clamp(frame-167,0,zoomX.length-1)
  if (n===1) {
    const x=zoomX[i],y=zoomY[i]
    return {x,y,w:1920-2*x,h:1080-2*y,r:22*(960-x)/342,alpha:1}
  }
  const alpha=(n===0 ? leftAlpha : rightAlpha)[clamp(frame-154,0,12)]
  if (n===0) return {x:71,y:381,w:539,h:318,r:[19,0,0,19],alpha}
  return {x:1310,y:381,w:561,h:318,r:[0,19,19,0],alpha}
}

// Keyframes use fractions of the frame, so the same template is resolution independent.
export function coords(layer,time) {
  const keys=layer.keys
  const index=keys.findIndex(k=>k.t>=time)
  if(index<=0)return {...(index===0?keys[0]:keys.at(-1)),t:time}
  const a=keys[index-1],b=keys[index], mix=(time-a.t)/(b.t-a.t)
  const pos={t:time}
  for(const k of ['x','y','w','h','opacity'])pos[k]=a[k]+(b[k]-a[k])*mix
  return pos
}
export function putKey(layer,key) {
  layer.keys=layer.keys.filter(k=>Math.abs(k.t-key.t)>.001)
  layer.keys.push({...key})
  layer.keys.sort((a,b)=>a.t-b.t)
}
export function layerBox(layer,time,width,height) {
  const p=coords(layer,time)
  return {x:p.x*width,y:p.y*height,w:p.w*width,h:p.h*height,r:layer.radius*Math.min(width,height)/1080,alpha:p.opacity}
}
export function within(layer,time){return time>=layer.start-.0005 && time<layer.end-.00005}
function clip(ctx,b) {
  ctx.beginPath()
  ctx.roundRect(b.x,b.y,b.w,b.h,b.r)
  ctx.clip()
}
function fit(ctx,media,b,config){
  const width=media.videoWidth || media.naturalWidth || media.width
  const height=media.videoHeight || media.naturalHeight || media.height
  if(!width||!height)return
  const scale=(config.fit==='contain'?Math.min:Math.max)(b.w/width,b.h/height)*config.zoom
  const w=width*scale,h=height*scale
  ctx.drawImage(media,b.x+(b.w-w)*config.x/100,b.y+(b.h-h)*config.y/100,w,h)
}
const font='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif'
function text(ctx,str,x,y,size,max,color='#fff',slant=false,shadow=true){
  if(!str)return
  ctx.save()
  ctx.translate(x,y)
  if(slant)ctx.transform(1,0,-.23,1,0,0)
  ctx.font='bold '+size+'px '+font
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.fillStyle=color
  if(shadow){
    ctx.shadowColor='rgba(0,0,0,.65)'
    ctx.shadowBlur=size*.11
    ctx.shadowOffsetY=size*.055
  }
  ctx.fillText(str,0,-size*.025,max)
  ctx.restore()
}
function materials(ctx,p,frame,cache){
  p.slots.forEach((slot,i)=>{
    const image=cache.get(slot.file)
    if(!image)return
    const b=windowBox(i,frame)
    if(!b.alpha)return
    ctx.save()
    clip(ctx,b)
    // Opaque mat suppresses the old picture through the last fading frames.
    ctx.fillStyle=i===2?'#1a1a1a':'#141414'
    ctx.fillRect(b.x,b.y,b.w,b.h)
    ctx.globalAlpha=b.alpha
    fit(ctx,image,b,slot)
    ctx.restore()
  })
}
function speakerNames(ctx,p,frame) {
  if (frame<10 || frame>165) return
  p.names.forEach((value,i)=>{
    if(value===names[i])return
    const [x,y,w,h,size]=nameBoxes[i]
    const strength=clamp((frame-10)/20,0,1)*clamp(i===1?(162-frame)/13:(166-frame)/24,0,1)
    ctx.save()
    // Use the dark center strip so moving red arrows never bleed into the mask.
    const h0=i===1?36:31
    const a=x-w/2,b=y-h0/2
    ctx.drawImage(ctx.canvas,x-24,b-6,48,2,a,b-1,w,h0+3)
    ctx.globalAlpha=strength
    text(ctx,value,x,y,size,w-2,'#fff',true)
    ctx.restore()
  })
}
function characters(ctx,p,frame,cache) {
  if(frame<149 || frame>=187)return
  const isNew=cache.has(p.slots[1].file)
  if(!isNew && p.keyword===keyword)return
  const box=windowBox(1,frame)
  const scale=box.w/684
  ctx.save()
  clip(ctx,box)
  ctx.translate(box.x,box.y)
  ctx.scale(scale,box.h/382)
  const words=[...p.keyword]
  for(let j=0;j<4;j++){
    if(frame<[149,151,154,156][j] || frame>=[185,186,187,187][j])continue
    const x=[168,300,432,569][j]
    // A clean crop from just before the title appears lets users clear a glyph.
    if(!isNew && !words[j] && cache.has('clean')) {
      ctx.drawImage(cache.get('clean'),618+x-34,369,87,113,x-34,20,87,113)
    } else if(words[j]) {
      if(isNew) {
        for(let k=17;k>=0;k--) {
          ctx.fillStyle=k===0?'#006a63':'hsl(117,96%,'+(40-k*1.2)+'%)'
          ctx.fillRect(x-31+k,25+k*.94,62,86)
        }
      } else {
        ctx.fillStyle='#006a63'
        ctx.fillRect(x-30,32,60,69)
      }
      text(ctx,words[j],x,67,51,56)
    }
  }
  ctx.restore()
}
function subtitle(ctx,p,frame){
  const index=captions.findIndex(([start,end])=>frame>=start && frame<end)
  if (index<0 || captions[index][2]===p.captions[index])return
  const w=captions[index][3]+22,x=960-w/2
  // Mirror a dark strip beneath the bottom caption, clear of the zooming window.
  ctx.drawImage(ctx.canvas,x,967,w,4,x,911,w,55)
  text(ctx,p.captions[index],960,937,44,1760)
}
export function composite(ctx,base,p,time,cache,original=false){
  const {width,height}=ctx.canvas
  if(typeof base.draw==='function')base.draw(ctx,0,0,width,height)
  else ctx.drawImage(base,0,0,width,height)
  if(original)return
  if(p.split) {
    const frame=frameAt(time)
    ctx.save()
    ctx.scale(width/1920,height/1080)
    materials(ctx,p,frame,cache)
    speakerNames(ctx,p,frame)
    characters(ctx,p,frame,cache)
    subtitle(ctx,p,frame)
    ctx.restore()
  }
  for(const layer of p.layers) {
    if(!within(layer,time) || layer.hidden)continue
    const box=layerBox(layer,time,width,height)
    ctx.save()
    clip(ctx,box)
    ctx.globalAlpha=box.alpha
    if(layer.background) {
      ctx.fillStyle=layer.background
      ctx.fillRect(box.x,box.y,box.w,box.h)
    }
    if(layer.type==='text') {
      const lines=layer.text.split('\n')
      const lineHeight=box.h/lines.length
      lines.forEach((line,j)=>text(ctx,line,box.x+box.w/2,box.y+lineHeight*(j+.5),
        lineHeight*.72,box.w*.95,layer.color))
    } else if (cache.has(layer.file))fit(ctx,cache.get(layer.file),box,layer)
    ctx.restore()
  }
}
