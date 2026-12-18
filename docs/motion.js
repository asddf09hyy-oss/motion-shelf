// Fine, continuously deformed strands. Only animate while the banner is visible.
export function initMotion() {
  const canvas = document.querySelector('#wave')
  const control = document.querySelector('#motion')
  const ctx = canvas.getContext('2d', { alpha: false })
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let play = !reduced.matches, visible = true, raf = 0, last = 0, phase = .72
  let width, height, ratio, narrow
  const { cos, sin } = Math
  const glow = document.createElement('canvas')
  const haze = glow.getContext('2d')
  const ribbon = document.createElement('canvas')
  const brush = ribbon.getContext('2d')
  const particles = Array.from({ length: 1300 }, () => [Math.random(), Math.random(), Math.random()])

  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    narrow = Math.max(0, Math.min(1, (880 - width) / 500))
    ratio = Math.min(window.devicePixelRatio, 2)
    canvas.width = ribbon.width = Math.round(width * ratio)
    canvas.height = ribbon.height = Math.round(height * ratio)
    glow.width = Math.round(width / 4)
    glow.height = Math.round(height / 4)
    ctx.scale(ratio, ratio)
    brush.scale(ratio, ratio)
    draw()
  }

  function draw() {
    const t = phase
    const x0 = width * (.28 - .15 * narrow)
    const w = width - x0
    const h = height * (1 - narrow * .18)
    const g = brush.createLinearGradient(x0, 0, width, 0)
    for (const [p, c] of [[0,'#3e0d03'],[.24,'#bc2c09'],[.39,'#ff632a'],[.5,'#ff3510'],[.63,'#ff4d15'],[.72,'#ff8950'],[.8,'#ff3310'],[1,'#ff5f20']]) g.addColorStop(p, c)
    brush.clearRect(0, 0, width, height)
    brush.globalCompositeOperation = 'lighter'
    brush.strokeStyle = g
    brush.save()
    brush.translate(x0, height * .016)
    const wave = sin(t), drift = sin(t*.73+.7), sway = cos(t*.89)
    for (let n = 0; n < 132; n++) {
      const u = n / 131, v = u-.5, s = sin(3.14*u), fine = sin(u * 57 + t)
      // Match tangent vectors at each join so that every filament is smooth.
      const x1=.387-v*.038, y1=.59+.46*v-.115*s+.08*drift
      const x2=.723+.142*v+.023*sway, y2=.41+.32*v-.16*s+.063*wave
      const dx=.118+.028*v+.012*wave, dy=-.35+.22*v-.13*s+.07*sway
      const ex=.115+.036*v, ey=.46+.33*v-.11*s+.07*drift
      brush.beginPath()
      brush.moveTo(-w*.1,h*(.64+.16*v))
      brush.bezierCurveTo(
        w*.19,h*(.13 + v*.92+.06*sway),
        w*(x1-dx),h*(y1-dy),
        w*x1,h*y1)
      brush.bezierCurveTo(
        w*(x1+dx),h*(y1+dy),
        w*(x2-ex),h*(y2-ey),
        w*x2,h*y2)
      brush.bezierCurveTo(
        w*(x2+ex),h*(y2+ey),
        w*(.941+.16*v),h*(1.02+.43*v+.12*s-.13*drift),
        w*1.13,h*(-.41+.16*v+.21*drift))
      brush.lineWidth = n % 9 === 0 ? .98 : .62
      brush.globalAlpha = (.38+.12*fine+.16*cos(u*17-.8*t)) * (n%13 === 0 ? 1.7 : 1.21)
      brush.stroke()
    }
    brush.restore()

    ctx.fillStyle = '#0c0c0e'
    ctx.fillRect(0,0,width,height)
    const sky = ctx.createRadialGradient(width*.74, height*.55, 0, width*.74, height*.55, width*.45)
    sky.addColorStop(0,'#28130f')
    sky.addColorStop(.49,'#190e0c')
    sky.addColorStop(1,'#0c0c0e')
    ctx.fillStyle = sky
    ctx.fillRect(0,0,width,height)
    ctx.fillStyle = '#ff8e5d'
    for (const [x,y,r] of particles) {
      ctx.globalAlpha = r*r*.3*(.72 + sin(r*123+t)*.28)
      ctx.fillRect(x0+w*x, height*y+sin(t+x*24)*3, r*1.3, r*1.3)
    }
    ctx.globalAlpha = 1
    haze.clearRect(0,0,glow.width,glow.height)
    haze.drawImage(ribbon,0,0,glow.width,glow.height)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    if ('filter' in ctx) {
      ctx.filter = 'blur(16px)'
      ctx.globalAlpha = .55
      ctx.drawImage(glow,0,0,width,height)
      ctx.filter = 'blur(3px)'
      ctx.globalAlpha = .43
      ctx.drawImage(glow,0,0,width,height)
    }
    ctx.restore()
    ctx.drawImage(ribbon,0,0,width,height)
    const shade = ctx.createLinearGradient(0,0,width,0)
    shade.addColorStop(.22,'#0c0c0e')
    shade.addColorStop(.44+narrow*.13,'rgba(12,12,14,'+(.32+.54*narrow)+')')
    shade.addColorStop(.63+narrow*.21,'rgba(12,12,14,'+(.015+.22*narrow)+')')
    shade.addColorStop(1,'rgba(12,12,14,0)')
    ctx.fillStyle = shade
    ctx.fillRect(0,0,width,height)
    const fade = ctx.createLinearGradient(0,0,0,height)
    fade.addColorStop(0,'rgba(12,12,14,.24)')
    fade.addColorStop(.32,'rgba(12,12,14,0)')
    fade.addColorStop(.65,'rgba(12,12,14,0)')
    fade.addColorStop(1,'#0c0c0e')
    ctx.fillStyle = fade
    ctx.fillRect(0,0,width,height)
  }
  function tick(now) {
    if (now - last >= 1000 / 25 - .8) {
      phase += Math.min(66,now-last) * .00047
      last = now
      draw()
    }
    raf = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(raf)
    if (play && visible && !document.hidden) raf = requestAnimationFrame(tick)
    control.title = play ? '暂停背景动画' : '播放背景动画'
    control.setAttribute('aria-label',control.title)
    control.querySelector('use').setAttribute('href','assets/icons.svg#'+(play?'Pause':'Play'))
  }
  control.onclick = () => { play = !play; sync() }
  reduced.addEventListener('change', () => { play = !reduced.matches; sync() })
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() }).observe(canvas)
  document.addEventListener('visibilitychange',sync)
  new ResizeObserver(resize).observe(canvas)
  resize()
  sync()
}
