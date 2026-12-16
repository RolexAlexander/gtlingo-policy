/* The story: what the camera, the words and the progress bar do at each point of the scroll. */
import { createWorld } from './world.js'
const root = new URL('.', import.meta.url).href
const html = document.documentElement
const wrap = document.getElementById('journey'), header = document.getElementById('main-header')
const $ = (s, el = wrap) => el.querySelector(s)
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x) }

/* Timeline. Each shot maps story time to a frame: [time, frame] points. Between places the camera flies through cloud,
   and the next scene takes over while the cloud is thickest. */
const SHOTS = [
  { shot: '1', at: [[0, 0], [7, 17], [57, 61]], needle: [.5344, .7236], lift: 1.25 },
  { shot: '2_A', at: [[57, 0], [91, 33]], lift: 1.2 },
  { shot: '2_B', at: [[87, 31], [92, 35.5], [126, 58], [136, 70]], push: .16, lift: 1.25 },
  { shot: '3', at: [[132, 2], [136, 8], [188, 63], [197, 71]], mist: .55, push: .14, lift: 1.5, haze: [.80, .86, .88] },
  { shot: '4', at: [[193, 1], [197, 8], [246, 63], [254, 71]], push: .14, lift: 1.45, haze: [.76, .79, .73] },
  { shot: '5', at: [[250, 1], [254, 8], [303, 63], [311, 70]], mist: 1, fall: [.49, .93], push: .16, lift: 1.4, haze: [.86, .90, .92] },
  { shot: '1', at: [[307, 61], [353, 17], [360, 1]], lift: 1.25, haze: [.94, .88, .76] },
  { shot: '6', at: [[358, 58], [372, 71]], phone: true, needle: [.5344, .7236], lift: 1.25 }
]
const END = 388
const PHONE = new Float32Array([33.79834, 11.04899, 0, -23.82421, 18.2248, 2.81965, 7.52519, -19.4361, 1])
const play = '<a class="action" href="https://play.google.com/store/apps/details?id=com.ontech.gtlingo"><svg width="18" height="20" viewBox="0 0 20 22" fill="currentColor" aria-hidden="true"><path d="M1 1v20l10-10zM3 0l9 10 3-3zM13 11l3 3 4-3-4-3zM3 22l12-7-3-3z"/></svg>Get it on Google Play</a>'
const CHAPTERS = [
  { name: 'The explorer’s desk', from: -9, to: 9, title: 'Translate <em>Guyanese Creolese,</em> even offline.', text: 'Speak or type in English, Spanish or Creolese. Set up once, then translate anywhere in Guyana.', extra: play },
  { name: 'The map', from: 18, to: 60, title: 'Three languages. <em>One app.</em>', text: 'Choose English, Spanish or Guyanese Creolese. Switch whenever the conversation changes.' },
  { name: 'Georgetown', from: 96, to: 125, title: 'Speak or type. <em>Get a translation in seconds.</em>', text: 'Ask a question at Stabroek Market and see it in Creolese.' },
  { name: 'Essequibo River', from: 141, to: 186, title: 'No signal? <em>No problem.</em>', text: 'After the one-time download, GTLingo translates on your phone, even beyond the last cell tower.' },
  { name: 'The village', from: 202, to: 242, title: 'Talk <em>face to face.</em>', text: 'Take turns speaking in conversation mode. Each person sees the reply in their own language.' },
  { name: 'Kaieteur Falls', from: 260, to: 299, title: 'Hear it <em>out loud.</em>', text: 'Tap the speaker to hear your translation. Listen again at your own pace.' },
  { name: 'Back at the desk', from: 344, to: 999, title: 'Your words stay <em>on your phone.</em>', text: 'GTLingo translates on your device. Your voice and translations stay with you.', extra: play }
]
const bars = '<i></i><i></i><i></i><i></i>'
const SAMPLES = [
  { from: 98, to: 125, html: '<span class="say">What’s the price?</span><span class="say reply" data-at="107">Wah de price?</span>' },
  { from: 142, to: 161, html: `<small class="signal" data-bars="4"><b>${bars}</b>Connected</small>` },
  { from: 161, to: 168, html: `<small class="signal" data-bars="1"><b>${bars}</b>Low signal</small>` },
  { from: 168, to: 187, html: `<small class="signal" data-bars="0"><b>${bars}</b>No service</small><span class="say">How much farther?</span><span class="say reply" lang="es" data-at="174">¿Cuánto falta?</span>` },
  { from: 205, to: 242, html: '<span class="say" lang="es">¿Cómo estás?</span><span class="say reply" data-at="213">How are you?</span>' },
  { from: 263, to: 299, html: '<span class="say speaker"><svg width="30" height="24" viewBox="0 0 26 20" aria-hidden="true"><path d="M2 7H6L12 2V18L6 13H2Z" fill="currentColor"/><path d="M15 6Q20 10 15 14M18 3Q26 10 18 17" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round"/></svg><b><i></i><i></i><i></i><i></i><i></i><i></i><i></i></b></span>' }
]

const frameAt = (s, T) => {
  const p = s.at
  let n = 0
  while (n < p.length - 2 && T > p[n + 1][0]) n++
  return p[n][1] + (p[n + 1][1] - p[n][1]) * clamp((T - p[n][0]) / (p[n + 1][0] - p[n][0]))
}
const layersAt = T => {
  const on = SHOTS.filter((s, n) => T >= (n ? s.at[0][0] : -1) && (T < s.at.at(-1)[0] || n === SHOTS.length - 1))
  return on.map(s => {
    const a = s.at[0][0], b = s.at.at(-1)[0], n = SHOTS.indexOf(s)
    const before = SHOTS[n - 1], over = before ? before.at.at(-1)[0] - a : 0, x = over > 0 ? clamp((T - a) / over) : 1
    // Pushing forward gathers pace on the way into the cloud.
    const push = (s.push || 0) * ((T - a) / (b - a) * .35 + ease((T - b + 12) / 12) * .65)
    const close = s.phone ? ease((T - 358) / 16) : 0
    return {
      shot: s.shot, i: frameAt(s, T), reveal: s.haze ? ease((x - .38) / .24) : x,
      zoom: 1 + Math.max(0, push) + close * (narrow ? .75 : .5), aim: close ? [.455, .9, narrow ? .5 : .68, narrow ? .4 : .7, close] : null,
      mist: s.mist || 0, fall: s.fall, lift: s.lift, phone: s.phone ? 1 : 0, toPhone: PHONE,
      needle: s.needle && frameAt(s, T) < (s.phone ? 99 : 1) ? s.needle : null
    }
  })
}
/* Cloud thickness around each change of place */
const cloudAt = T => {
  for (let n = 1; n < SHOTS.length; n++) {
    const s = SHOTS[n]
    if (!s.haze) continue
    const a = s.at[0][0], mid = (a + SHOTS[n - 1].at.at(-1)[0]) / 2, off = Math.abs(T - mid)
    if (off < 10) return { cloud: 1 - ease((off - .9) / 9.1), haze: s.haze, rush: (T - mid + 10) / 20 * .95 }
  }
  return {}
}
const bloomAt = T => ease((T - 78) / 12) * ease((101 - T) / 10)

wrap.innerHTML = `<div class="stage">
  <div class="view"><img class="poster" alt="" fetchpriority="high" src="${root}still-0.webp"></div>
  <div class="shade"></div>
  ${CHAPTERS.map((c, i) => `<div class="caption" data-i="${i}"><h${i ? 2 : 1}>${c.title}</h${i ? 2 : 1}><p>${c.text}</p>${c.extra || ''}</div>`).join('')}
  <div class="samples" aria-hidden="true">${SAMPLES.map(s => `<div class="sample">${s.html}</div>`).join('')}</div>
  <nav class="track" aria-label="Journey chapters"><button class="next"><span>Scroll to explore</span><svg width="14" height="18" viewBox="0 0 14 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 1v15M1 10l6 6 6-6"/></svg></button>
  <div class="steps"><div class="line"></div>${CHAPTERS.map((c, i) => `<button class="step" data-i="${i}" aria-label="${c.name}"><span>${c.name}</span></button>`).join('')}</div></nav>
</div>`
const stage = $('.stage'), shade = $('.shade'), view = $('.view'), poster = $('.poster'), line = $('.line'), next = $('.next')
const captions = [...wrap.querySelectorAll('.caption')], samples = [...wrap.querySelectorAll('.sample')], steps = [...wrap.querySelectorAll('.step')]
const replies = [...wrap.querySelectorAll('[data-at]')].map(el => [el, +el.dataset.at])
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData === true
wrap.hidden = false
html.classList.add('in-story')
html.classList.remove('gt-loading')
document.querySelectorAll('body>.hero,body>.features-section').forEach(el => { if (el.id === 'features') el.id = 'plain-features'; el.hidden = true })
stage.id = 'features'

/* Scroll position to story time */
let top = 0, run = 1, box = null, narrow = false, world = null, fine = 1
function measure() {
  wrap.style.setProperty('--head', header.offsetHeight + 'px')
  const logo = header.querySelector('.logo-img'), links = header.querySelector('.nav-link:last-child')
  wrap.style.setProperty('--edge', Math.max(24, logo.getBoundingClientRect().left) + 'px')
  wrap.style.setProperty('--far', Math.max(20, stage.offsetWidth - (links?.getBoundingClientRect().right || stage.offsetWidth - 24)) + 'px')
  const r = wrap.getBoundingClientRect()
  top = r.top + scrollY
  run = r.height - stage.offsetHeight
  const W = stage.offsetWidth, H = stage.offsetHeight
  narrow = W / H < 1.05
  let fw, fh, x, y
  if (narrow) {            // tall screens: full screen while travelling, easing up above the words when they appear
    fh = H * 1.03; fw = fh * 16 / 9
    box = { w: W / fw, h: H / fh, x: 0, y: .015, follow: true }
  } else {                 // wide screens: full-bleed, the subject a little right of centre
    fw = Math.max(W, H * 16 / 9) * 1.16; fh = fw * 9 / 16
    x = (W - fw) / 2 + W * .055; y = (H - fh) * .5
    box = { w: W / fw, h: H / fh, x: -x / fw, y: -y / fh }
  }
  Object.assign(poster.style, { width: fw + 'px', height: fh + 'px', left: (narrow ? W / 2 - .5 * fw : -box.x * fw) + 'px', top: -box.y * fh + 'px' })
  world?.setPortrait(narrow && box.w < .445)
  sizeCanvas()
}
function sizeCanvas() {
  if (!world) return
  const c = world.canvas, w = view.offsetWidth, h = view.offsetHeight
  const k = Math.min(devicePixelRatio || 1, 2, Math.sqrt((narrow ? 1.1e6 : 1.75e6) / (w * h))) * fine
  const cw = Math.round(w * k), ch = Math.round(h * k)
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch }
}
const timeAt = y => clamp((y - top) / run) * END
const go = i => {
  if (i >= CHAPTERS.length) return document.getElementById('how-it-works').scrollIntoView({ behavior: still ? 'auto' : 'smooth' })
  const c = CHAPTERS[i]
  const T = i === 0 ? 0 : i === CHAPTERS.length - 1 ? 378 : i === 1 ? 54 : c.from + (c.to - c.from) * .62
  scrollTo({ top: top + T / END * run + 1, behavior: still ? 'auto' : 'smooth' })
}

/* Words: fade and drift with the scroll, so they are part of the same movement */
let chapter = -1, shown = false
function words(T) {
  let ink = 0
  captions.forEach((el, i) => {
    const c = CHAPTERS[i], a = ease((T - c.from) / 7), b = ease((c.to - T) / 7), o = Math.min(a, b)
    ink = Math.max(ink, o)
    const show = o > .01
    if (show !== el.shown) { el.shown = show; el.inert = !show }
    if (o === el.at) return
    el.at = o
    el.style.opacity = o.toFixed(3)
    el.style.translate = `0 ${((b - a) * 34).toFixed(1)}px`
  })
  if (!shown && ink !== shade.at) { shade.at = ink; shade.style.opacity = (narrow ? ease(ink * 2) : .12 + .88 * ink).toFixed(3) }
  samples.forEach((el, i) => {
    const s = SAMPLES[i], on = T >= s.from && T < s.to
    if (on !== el.lit) { el.lit = on; el.classList.toggle('on', on) }
  })
  for (const [el, at] of replies) if (el.said !== (T >= at)) el.classList.toggle('said', el.said = T >= at)
  let n = 0
  CHAPTERS.forEach((c, i) => { if (T >= c.from - 4) n = i })
  if (n !== chapter) {
    chapter = n
    steps.forEach((s, i) => s.setAttribute('aria-current', String(i === n)))
    $('span', next).textContent = n === 0 ? 'Scroll to explore' : n === CHAPTERS.length - 1 ? 'How it works' : 'Next'
  }
  if (T !== line.at) { line.at = T; line.style.transform = `scaleX(${clamp(T / 376)})` }
  return ink
}

/* Looking around: mouse, phone tilt, or a slow drift when nobody moves */
const aim = [0, 0], eye = [0, 0]
let lastMove = -1e9, tilt = null
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return
  aim[0] = e.clientX / innerWidth * 2 - 1; aim[1] = e.clientY / innerHeight * 2 - 1
  lastMove = performance.now()
}, { passive: true })
addEventListener('deviceorientation', e => {
  if (e.gamma == null) return
  tilt ||= [e.gamma, e.beta]
  tilt[0] += (e.gamma - tilt[0]) * .02; tilt[1] += (e.beta - tilt[1]) * .02
  aim[0] = clamp((e.gamma - tilt[0]) / 14, -1, 1); aim[1] = clamp((e.beta - tilt[1]) / 14, -1, 1)
  lastMove = performance.now()
}, { passive: true })

const touch = matchMedia('(pointer: coarse)').matches
let ink = 1, pos = 0, target = 0, before = 0, speed = 0, beat = 0, skip = false
const gaps = []
function tick(now) {
  beat = requestAnimationFrame(tick)
  if (scrollY > top + run + stage.offsetHeight || document.hidden) { before = 0; return }
  const raw = before ? now - before : 16.7, dt = Math.min(raw, 50) / 1000
  before = now
  target = timeAt(scrollY)
  const last = pos
  pos += (target - pos) * (1 - Math.exp(-dt * 7.5))
  if (Math.abs(target - pos) < .004) pos = target
  speed += ((pos - last) / dt - speed) * .2
  // Nothing is moving: halve the drawing rate to save battery.
  const calm = touch && pos === target && now - lastMove > 1500
  if (calm && (skip = !skip)) return
  if (!calm && raw < 100) {
    gaps.push(raw)
    if (gaps.length === 45) {
      const mid = gaps.sort((a, b) => a - b)[30]
      gaps.length = 0
      if (mid > 21 && fine > .55) { fine *= .85; sizeCanvas() }
    }
  }
  const follow = 1 - Math.exp(-dt * 4), sway = now / 1000, rest = ease((now - lastMove - 1200) / 2500)
  eye[0] += ((aim[0] * (1 - rest) + Math.sin(sway * .37) * .55 * rest) - eye[0]) * follow
  eye[1] += ((aim[1] * (1 - rest) + Math.sin(sway * .29 + 1) * .4 * rest) - eye[1]) * follow
  const layers = layersAt(pos)
  for (const L of layers) L.spin = -eye[0] * 2.2
  const reach = narrow ? .6 : 1
  // While one scene fully covers the other, only that one is drawn.
  const seen = layers.length > 1 ? (layers[1].reveal >= 1 ? layers.slice(1) : layers[1].reveal <= 0 ? layers.slice(0, 1) : layers) : layers
  let frame = box
  if (narrow) {
    const k = 1 + .34 * ease((ink - .4) / .6)
    frame = { ...box, w: box.w * k, h: box.h * k, y: .015 }
  }
  const ok = world.draw(now, seen, frame, [eye[0] * .026 * reach, eye[1] * .02 * reach], { ink, narrow, bloom: bloomAt(pos), ...cloudAt(pos) })
  if (ok && !shown) { shown = true; view.classList.add('ready'); setTimeout(() => wrap.classList.add('live'), 750) }
  ink = words(pos)
  // Ask for the sharp frames we need now, then where we are heading, then a little beyond.
  const list = [], dir = target - pos || speed
  const near = (T, ahead) => {
    for (const L of layersAt(clamp(T, 0, END))) {
      const n = world.bracket(L.shot, L.i), back = (L.shot === '1' && T > 200) !== dir < 0
      list.push([L.shot, n], [L.shot, n + 1])
      for (let k = 1; k <= ahead; k++) list.push([L.shot, back ? n - k : n + 1 + k])
    }
  }
  if (Math.abs(target - pos) > 14) near(target, 0)
  near(pos, 0)
  near(pos + speed * .35, 2)
  world.want(list)
}

function simple() {        // Reduced motion, data saver, or no WebGL2: still pictures, same words
  wrap.classList.remove('live')
  wrap.classList.add('still')
  shown = false
  view.classList.remove('ready')
  cancelAnimationFrame(beat)
  const step = () => { words(timeAt(scrollY)); const src = `${root}still-${chapter}.webp`; if (poster.src !== src) poster.src = src }
  addEventListener('scroll', step, { passive: true })
  measure(); step()
}
steps.forEach((s, i) => { s.onclick = () => go(i) })
next.onclick = () => go(chapter + 1)
document.querySelectorAll('a[href="#features"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); go(1) }))
const tone = () => html.classList.toggle('on-story', scrollY < top + run + stage.offsetHeight - header.offsetHeight)
addEventListener('scroll', tone, { passive: true })
addEventListener('resize', () => { measure(); tone() })
measure(); tone(); words(timeAt(scrollY))
if (location.hash === '#features') go(1)

if (still) simple()
else createWorld(view, root, { portrait: narrow && box.w < .445 }).then(async w => {
  world = w
  view.append(w.canvas)
  view.addEventListener('worldlost', simple, { once: true })
  measure()
  pos = target = timeAt(scrollY)
  const order = [...new Set([...layersAt(pos).map(l => l.shot), '1', '2_A', '2_B', '3', '4', '5', '6'])]
  await w.prepare(order[0])
  beat = requestAnimationFrame(tick)
  w.screen(root + 'app_screen.webp')
  for (const id of order.slice(1)) await w.prepare(id).catch(() => w.prepare(id)).catch(() => {})
  for (const id of order) { w.ahead(id); while (!w.idle()) await new Promise(r => setTimeout(r, 250)) }
}).catch(e => { console.warn('3D view unavailable:', e.message); simple() })
window.__story = { get pos() { return pos }, get target() { return target }, END, go }
