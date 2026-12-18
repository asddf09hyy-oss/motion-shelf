export const $ = (selector, parent = document) => parent.querySelector(selector)
export const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)]
export const icon = name => '<svg class="ic" aria-hidden="true"><use href="assets/icons.svg#' + name + '"/></svg>'
export const esc = val => String(val ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const categories = ['字幕','花字','转场','素材罗列','分屏画中画','拼贴动画','数据与关系图','引文与高亮','地图动效','画面质感']
export function parseName(filename) {
  const parts = filename.replace(/\.[^.]+$/, '').replace(/^\d+[_ -]+/, '').split('_').map(s => s.trim()).filter(Boolean)
  const category = (parts.length > 2 || (parts.length === 2 && categories.includes(parts[0]))) ? parts.shift() : '未分类'
  return {category, title: parts.shift() || '未命名模板', description: parts.join(' ')}
}
export function clock(time) {
  if (!Number.isFinite(time)) return '--:--'
  const pad = n => String(Math.floor(n)).padStart(2, '0')
  return (time >= 3600 ? pad(time/3600)+':' : '') + pad(time/60%60) + ':' + pad(time%60)
}
export const mb = size => size < 1048576 ? Math.max(1,Math.round(size/1024))+' KB' : (size/1048576).toFixed(2) + ' MB'
let hideTimer
export function tell(message) {
  const toast = $('#notice')
  const layer = document.fullscreenElement || $('dialog[open]') || document.body
  if(toast.parentNode !== layer) layer.appendChild(toast)
  toast.textContent = message
  toast.hidden = false
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => toast.hidden = true, 2900)
}
export const prefs = {
  get(key, fallback){
    try {return JSON.parse(localStorage.getItem('shelf:'+key)) ?? fallback}
    catch {return fallback}
  },
  set(key, val) {
    try {localStorage.setItem('shelf:'+key, JSON.stringify(val))}
    catch {tell('当前浏览器无法保存偏好设置')}
  }
}
