import {initMotion} from './motion.js'
import {$, $$, icon, esc, clock, mb, categories, parseName, prefs, tell} from './util.js'
import {playerHTML, bindPlayer, pauseAll} from './player.js'
import {readLocal, initEditor} from './editor.js'
initMotion()

const collection = $('#collection'), detail = $('#detail'), search = $('#query')
const likes = new Set(prefs.get('likes',[]))
const state = {favorites:false,category:'全部', sort:prefs.get('sort','最新添加'), mode:prefs.get('mode',null)}
let items = [], editor
const sorters = {
  '最新添加': (a,b) => Date.parse(b.date)-Date.parse(a.date),
  '最早添加': (a,b) => Date.parse(a.date)-Date.parse(b.date),
  '名称排序': (a,b) => a.title.localeCompare(b.title, 'zh-Hans-CN', {numeric:true})
}
if (!Object.hasOwn(sorters,state.sort)) state.sort='最新添加'
const availableCategories = () => [...new Set([...categories,...items.map(i=>i.category)])]
const heart = i => `<button class="heart" data-id="${esc(i.id)}" aria-pressed="${likes.has(i.id)}" aria-label="收藏 ${esc(i.title)}" title="${likes.has(i.id)?'取消收藏':'收藏'}">${icon('Heart')}</button>`
function toggleLike(item) {
  const added = !likes.has(item.id)
  if (added) likes.add(item.id)
  else likes.delete(item.id)
  prefs.set('likes',[...likes])
  $$('.heart').filter(btn=>btn.dataset.id === item.id).forEach(btn=>{
    btn.setAttribute('aria-pressed',added)
    btn.title=added?'取消收藏':'收藏'
  })
  tell(added?'已加入我的收藏':'已取消收藏')
  if (state.favorites) render()
}

function cleanup(container) {
  $$('.player',container).forEach(el=>el.cleanup?.())
  $$('video',container).forEach(v => { v.onpause=v.onerror=null; v.pause(); v.removeAttribute('src'); v.load() })
  container.replaceChildren()
}
function stats(i){
  const values = [
    ['分辨率', i.width ? i.width+' × '+i.height : '—'],
    i.fps ? ['帧率',i.fps+' fps'] : ['格式',i.filename.split('.').pop().toUpperCase()],
    ['时长',i.duration ? i.duration.toFixed(2)+' s' : '—'],
    i.size ? ['大小',mb(i.size)] : ['来源','GitHub']
  ]
  return values.map(([k,v])=> `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')
}
function fullCard(item) {
  const card = document.createElement('article')
  card.className='template'
  card.innerHTML=playerHTML(item)+`
    <section class="info">
      <div class="meta-top">
        <button class="kind">${icon(item.category === '分屏画中画' ? 'Columns3':'Layers')}${esc(item.category)}</button>
        ${item.local?'<span class="local-label">本机</span>':''}
        <div class="spacer"></div>
        ${heart(item)}
      </div>
      <h2>${esc(item.title)}</h2>
      ${item.description ? '<p>'+esc(item.description)+'</p>' : ''}
      ${item.tags.length?'<div class="tag-row">'+item.tags.map(t=>'<button class="tag">'+esc(t)+'</button>').join('')+'</div>':''}
      <dl class="stats">${stats(item)}</dl>
      <div class="actions">
        <a class="btn primary" download="${esc(item.filename)}" href="${esc(item.original)}">${icon('Download')}下载原片</a>
        ${item.local ? '<button class="btn secondary edit">'+icon('Pencil')+'编辑</button><button class="icon-btn remove" aria-label="移除本机模板" title="移除本机模板">'+icon('Trash2')+'</button>'
          : '<button class="btn secondary share">'+icon('Link2')+'复制链接</button>'}
      </div>
    </section>`
  bindPlayer(card,item,()=> $('.stats',card).innerHTML=stats(item))
  $('.kind',card).onclick = () => {detail.close(); search.value='';chooseCategory(item.category)}
  $$('.tag',card).forEach(el=>el.onclick=()=>{
    detail.close()
    search.value=el.textContent
    chooseCategory('全部')
  })
  $('.heart',card).onclick=()=>toggleLike(item)
  if (item.local) {
    $('.edit',card).onclick=()=>{detail.close();editor.show(item)}
    $('.remove',card).onclick=()=>{detail.close();editor.remove(item)}
  } else {
    $('.share',card).onclick=async()=>{
      const url=new URL(location.href)
      url.hash='template/'+encodeURIComponent(item.id)
      try {await navigator.clipboard.writeText(url.href);tell('已复制模板链接')}
      catch {window.prompt('复制模板链接',url.href)}
    }
  }
  return card
}
function tile(item) {
  const card=document.createElement('article')
  card.className='tile'
  card.innerHTML=`
    <button class="cover" title="预览 ${esc(item.title)}" aria-label="预览 ${esc(item.title)}">
      <video playsinline muted loop preload="${item.poster?'none':'metadata'}" ${item.poster?'poster="'+esc(item.poster)+'"':''} src="${esc(item.preview)}"></video>
      <span class="duration">${clock(Math.ceil(item.duration))}</span>
    </button>
    <div class="tile-summary">
      <div><button class="title">${esc(item.title)}</button>
      <p>${[item.category, item.local?'本机':'',item.width>=3840?'4K':(item.width?item.height+'p':''),item.fps?item.fps+' fps':''].filter(Boolean).map(esc).join('　·　')}</p></div>
      ${heart(item)}
    </div>`
  const video=$('video',card), cover=$('.cover',card)
  video.onloadedmetadata=()=>{
    if (Number.isFinite(video.duration)) {
      item.duration ||= video.duration
      $('.duration',card).textContent=clock(Math.ceil(item.duration))
    }
  }
  cover.onpointerenter=e=>{
    if(e.pointerType==='mouse' && !matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(()=>{})
  }
  cover.onpointerleave = ()=>{video.pause();if(video.readyState)video.currentTime=0}
  cover.onclick=$('.title',card).onclick=()=>showItem(item,true)
  $('.heart',card).onclick=()=>toggleLike(item)
  return card
}
function showItem(item,autoplay=false) {
  pauseAll()
  const dest=$('#detail-content')
  cleanup(dest)
  dest.append(fullCard(item))
  if (!detail.open) detail.showModal()
  if (autoplay) $('video',dest).play().catch(()=>{})
}
function openLinkedItem() {
  if (!location.hash.startsWith('#template/')) return
  const target = items.find(i => location.hash === '#template/'+encodeURIComponent(i.id))
  if(target)showItem(target)
  else tell('未找到链接中的模板')
}
detail.addEventListener('close',()=>{
  cleanup($('#detail-content'))
  if(location.hash.startsWith('#template/')) history.replaceState(null,'',location.pathname+location.search)
})
window.addEventListener('hashchange',openLinkedItem)
function render() {
  closeMenus()
  cleanup(collection)
  const source = state.favorites ? items.filter(i=>likes.has(i.id)) : items
  const mode = state.mode || (items.length>1?'grid':'list')
  const words = search.value.trim().toLowerCase().replaceAll('#','').split(/\s+/).filter(Boolean)
  $('.search kbd').hidden = !!search.value
  $('#reset').hidden=!search.value
  const filtered = source.filter(i=>{
    if (state.category!=='全部' && i.category!==state.category) return false
    const content = [i.title,i.description,i.category,i.filename,...i.tags].join(' ').toLowerCase()
    return words.every(w=>content.includes(w))
  }).sort(sorters[state.sort])
  $('#results').textContent = words.length ? '找到 '+filtered.length+' 个匹配模板' : ''
  $('#count').textContent = filtered.length ? '共 '+filtered.length+' 个模板' : ''
  for(const key of ['grid','list']) $('#'+key).setAttribute('aria-pressed',key===mode)
  $('#sort span').textContent=state.sort
  collection.classList.toggle('grid',mode==='grid' && !!filtered.length)
  collection.setAttribute('aria-busy','false')
  if (filtered.length) {
    collection.append(...filtered.map(mode==='grid'?tile:fullCard))
    return
  }
  const noLikes=state.favorites&&!source.length, filteredOut=words.length || state.category!=='全部'
  const [symbol,title,desc,action,callback] = noLikes
    ? ['Heart','还没有收藏','点击模板旁的爱心，即可在这里快速找到它。','浏览模板',()=>go(false)]
    : filteredOut ? ['Search','没有匹配的模板','换个关键词，或查看其他分类。','清除筛选',()=>go(state.favorites)]
    : ['FolderOpen','还没有模板','添加一段视频，开始整理你的动效参考。','添加模板',()=>editor.show()]
  collection.innerHTML=`<div class="empty">${icon(symbol)}<h2>${title}</h2><p>${desc}</p><button class="btn secondary">${action}</button></div>`
  $('.empty button').onclick=callback
}
function closeMenus() {
  $$('.menu').forEach(menu=>{
    menu.hidden=true
    menu.previousElementSibling.setAttribute('aria-expanded','false')
  })
}
function openMenu(btn,options,current,choose) {
  const menu=btn.nextElementSibling
  const wasOpen=!menu.hidden
  closeMenus()
  if(wasOpen) return
  menu.replaceChildren(...options.map(option=>{
    const b=document.createElement('button')
    b.innerHTML=esc(option)+(option===current?icon('Check'):'')
    b.setAttribute('aria-pressed',option===current)
    b.onclick=()=>{closeMenus();choose(option)}
    return b
  }))
  btn.setAttribute('aria-expanded','true')
  menu.hidden=false
  menu.style.left=''
  menu.style.right=''
  if (menu.getBoundingClientRect().left<10){menu.style.left='0';menu.style.right='auto'}
}
function chooseCategory(value) {
  state.category=value
  filterBar()
  render()
}
function filterBar() {
  const box=$('#filters')
  const names=['全部',...availableCategories().filter(c=>c!=='全部')]
  const more=document.createElement('div')
  more.className='menu-host'
  more.innerHTML='<button class="chip" aria-haspopup="true" aria-expanded="false">更多'+icon('ChevronDown')+'</button><div class="menu" hidden></div>'
  $('.ic',more).classList.add('caret')
  const chips=names.map(name=>{
    const b=document.createElement('button')
    b.className='chip'
    b.setAttribute('aria-pressed',state.category===name)
    b.textContent=name
    b.onclick=()=>chooseCategory(name)
    return b
  })
  box.replaceChildren(...chips)
  if (box.scrollWidth<=box.clientWidth+1) return
  box.append(more)
  const overflow=[]
  let rest=chips.length
  while (rest>1 && box.scrollWidth>box.clientWidth+1) {
    const hidden=chips[--rest]
    hidden.remove()
    overflow.unshift(hidden.textContent)
  }
  if (overflow.includes(state.category)) {
    const active=chips[names.indexOf(state.category)]
    overflow.splice(overflow.indexOf(state.category),1)
    box.insertBefore(active,more)
    while (rest>1 && box.scrollWidth>box.clientWidth+1) {
      const hidden=chips[--rest]
      hidden.remove()
      overflow.unshift(hidden.textContent)
    }
  }
  $('button',more).onclick=e=>openMenu(e.currentTarget,overflow,state.category,chooseCategory)
}
function go(favorites){
  state.favorites=favorites
  $('#heading').textContent=favorites?'我的收藏':'动效模板库'
  $('#eyebrow').textContent=favorites?'MY FAVORITES':'MOTION LIBRARY'
  $('#likes').toggleAttribute('aria-current',favorites)
  $('#home').toggleAttribute('aria-current',!favorites)
  $(favorites?'#likes':'#home').setAttribute('aria-current','page')
  search.value=''
  chooseCategory('全部')
}
$('#home').onclick=()=>go(false)
$('#likes').onclick=()=>go(true)
$('#reset').onclick=()=>{search.value='';render();search.focus()}
search.oninput=render
$('#sort').onclick=e=>openMenu(e.currentTarget,Object.keys(sorters),state.sort,value=>{
  state.sort=value
  prefs.set('sort',value)
  render()
})
for (const key of ['grid','list']) $('#'+key).onclick=()=>{
  state.mode=key
  prefs.set('mode',key)
  render()
}
document.addEventListener('keydown',e=>{
  if ($('dialog[open]')) return
  if(e.key==='Escape') {
    closeMenus()
    if(e.target===search){search.value='';render();search.blur()}
  } else if(e.key==='/' && e.target!==search && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault()
    search.focus()
  }
})
document.addEventListener('click',e=>{
  if(!e.target.closest('.menu-host')) closeMenus()
  if(e.target.closest('[data-close]')) e.target.closest('dialog').close()
  if(e.target.matches('dialog')) {
    const rect=e.target.getBoundingClientRect()
    if(e.clientX < rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)e.target.close()
  }
})
let prevWidth
new ResizeObserver(([entry])=>{
  const w=entry.contentRect.width
  if (prevWidth!==w) {filterBar();prevWidth=w}
}).observe($('#filters'))

async function fetchJSON(file) {
  const res=await fetch(file,{cache:'no-cache'})
  if(!res.ok)throw new Error('未能读取 '+file)
  return res.json()
}
async function uploaded() {
  const list=await fetchJSON('uploads.json')
  return list.map(({filename,path,date})=>{
    const original=path.split('/').map(encodeURIComponent).join('/')
    return {...parseName(filename),filename,id:'upload-'+path,date,tags:[],preview:original+'#t=0.05',original}
  })
}
async function main() {
  editor=initEditor(availableCategories,(updated,removedId)=>{
    const old=items.find(i=>i.id===removedId)
    items=items.filter(i=>i.id!==removedId)
    if(updated) items.unshift(updated)
    else {
      likes.delete(removedId)
      prefs.set('likes',[...likes])
    }
    if(old?.local && old.preview!==updated?.preview)URL.revokeObjectURL(old.preview)
    go(false)
    window.scrollTo({top:0,behavior:'instant'})
  })
  const [base,extras,local]=await Promise.allSettled([fetchJSON('library.json'),uploaded(),readLocal()])
  items=[...local.value??[],...base.value??[],...extras.value??[]]
  if(base.status==='rejected' || (extras.status==='rejected' && location.hostname.endsWith('github.io'))) tell('部分公开模板加载失败，请刷新重试')
  if(local.status==='rejected')tell('无法访问本机存储，仍可浏览公开模板')
  filterBar()
  render()
  openLinkedItem()
}
main()
