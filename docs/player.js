import { $, icon, esc, clock, tell } from './util.js'

const control = (action, name, label) => '<button type="button" data-action="' + action + '" aria-label="' + label + '" title="' + label + '">' + icon(name) + '</button>'
export function playerHTML(item) {
  return `<div class="player" tabindex="0" aria-label="${esc(item.title)}，按空格播放，左右方向键逐帧查看">
    <video playsinline loop preload="${item.poster ? 'none' : 'metadata'}" ${item.poster ? 'poster="'+esc(item.poster)+'"' : ''} src="${esc(item.preview)}"></video>
    <p class="play-error" hidden>当前浏览器无法播放该视频，可以下载原片查看。</p>
    <div class="controls">
      ${control('play','Play','播放 (空格)')}
      <span class="timing position">00:00</span>
      <input class="seek" type="range" aria-label="播放进度" min="0" max="${item.duration || 1}" step="any" value="0">
      <span class="timing duration">${clock(Math.ceil(item.duration))}</span>
      ${control('volume','Volume2','静音 (M)')}
      <button data-action="rate" title="切换播放速度" aria-label="切换播放速度">1.0×</button>
      ${control('repeat','Repeat','关闭循环播放')}
      ${control('full','Maximize','全屏 (F)')}
    </div>
  </div>`
}
export function pauseAll(except) {
  document.querySelectorAll('video').forEach(v => { if (v !== except && !v.paused) v.pause() })
}

export function bindPlayer(container, item, onMeta) {
  const host = $('.player', container), video = $('video',host), seek = $('.seek',host)
  const byAction = action => $('[data-action="' + action + '"]',host)
  const set = (action, name, text) => {
    const button = byAction(action)
    button.innerHTML = icon(name)
    button.title = text
    button.setAttribute('aria-label', text)
  }
  let timer, pending = 0
  function wake() {
    host.classList.remove('idle')
    clearTimeout(timer)
    if (!video.paused) timer = setTimeout(() => host.classList.add('idle'), 2400)
  }
  function showProgress() {
    const max = video.duration || item.duration || 0
    seek.max = max || 1
    seek.value = video.currentTime
    seek.style.setProperty('--progress', (max ? video.currentTime / max * 100 : 0) + '%')
    $('.position',host).textContent = clock(video.currentTime)
    $('.duration',host).textContent = clock(Math.ceil(max))
    seek.setAttribute('aria-valuetext', video.currentTime.toFixed(2)+' 秒')
  }
  function jump(value) {
    if (video.readyState) {
      video.currentTime = Math.max(0,Math.min(video.duration, value))
      showProgress()
    } else {
      pending = value
      if (video.networkState !== 2) video.load()
    }
    wake()
  }
  function ready() {
    if (pending) { video.currentTime = pending; pending = 0 }
    if (Number.isFinite(video.duration)) item.duration ||= video.duration
    item.width ||= video.videoWidth
    item.height ||= video.videoHeight
    onMeta()
    showProgress()
  }
  const play = () => {
    if (video.paused) {
      pauseAll(video)
      video.play().catch(err => {
        if (err.name !== 'AbortError') $('.play-error',host).hidden = false
      })
    } else video.pause()
  }
  video.onloadedmetadata = ready
  if (video.readyState) ready()
  video.onplay = () => { set('play','Pause','暂停 (空格)');wake() }
  video.onpause = () => { set('play','Play','播放 (空格)');wake() }
  video.onerror = () => $('.play-error',host).hidden = false
  video.ontimeupdate = showProgress
  seek.oninput = () => jump(Number(seek.value))
  video.onclick = () => { host.focus({preventScroll:true}); play() }
  byAction('play').onclick = play
  byAction('volume').onclick = () => {
    video.muted = !video.muted
    set('volume', video.muted ? 'VolumeX':'Volume2',video.muted?'取消静音 (M)':'静音 (M)')
  }
  const rates = [1,1.25,1.5,2,.25,.5,.75]
  byAction('rate').onclick = e => {
    video.playbackRate = rates[(rates.indexOf(video.playbackRate)+1)%rates.length]
    e.currentTarget.textContent = (video.playbackRate === 1 ? '1.0' : video.playbackRate)+'×'
    tell('播放速度 '+e.currentTarget.textContent)
  }
  byAction('repeat').setAttribute('aria-pressed', 'true')
  byAction('repeat').onclick = e => {
    video.loop = !video.loop
    e.currentTarget.setAttribute('aria-pressed', video.loop)
    set('repeat','Repeat', video.loop?'关闭循环播放':'开启循环播放')
  }
  const full = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (host.requestFullscreen) await host.requestFullscreen()
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen()
      else host.classList.toggle('expanded')
    } catch { host.classList.toggle('expanded') }
  }
  host.onfullscreenchange = () => {
    const active = document.fullscreenElement === host
    set('full',active?'Minimize':'Maximize',active?'退出全屏 (F)':'全屏 (F)')
  }
  byAction('full').onclick = video.ondblclick = full
  host.onpointermove = host.onpointerdown = host.onfocusin = wake
  host.onkeydown = e => {
    const key = e.key.toLowerCase()
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (key === ' ' && !e.target.matches('button')) play()
    else if (key === 'f') full()
    else if (key === 'm') byAction('volume').click()
    else if (key === 'escape') host.classList.remove('expanded')
    else if (['arrowleft','arrowright',',','.'].includes(key)) {
      const direction = ['arrowleft',','].includes(key) ? -1 : 1
      const step = e.shiftKey ? 1 : 1/(item.fps || 30)
      video.pause()
      jump((pending || video.currentTime) + direction * step)
    } else return
    e.preventDefault()
  }
  if ('IntersectionObserver' in window) {
    const watch = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting && document.fullscreenElement !== host) video.pause()
    })
    watch.observe(host)
    host.cleanup = () => {watch.disconnect();clearTimeout(timer)}
  }
}
