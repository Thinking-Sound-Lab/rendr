// The director's desk: the film in the middle, and whatever is dragged, chosen or written goes into direction.json by itself.
import { FACES, act } from 'kit'
import { axes, clamp, eye, from, merge, near, sane, shift, tall, turn, wrap, zoom } from '/studio/edit.js'
import { Player } from '/studio/player.js'
const $ = (id) => document.getElementById(id), { abs, atan2, cos, exp, hypot, log, log2, max, min, PI, round, sin, tan } = Math, rad = PI / 180
const el = (tag, o = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v) } e.append(...inside.filter((x) => x != null)); return e }
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), secs = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`

// ---------------------------------------------------------------- open the film
const first = await fetch('/direction'); if (!first.ok) { $('wait').textContent = await first.text(); $('saved').textContent = 'Not open'; throw new Error('no direction') }
let known = first.headers.get('mark'), base = await first.json(), filmMark = (await (await fetch('/state')).json()).film
globalThis.STUDIO = { direction: base }; globalThis.FILM_URL = `${location.origin}/film/film.js`
let film
try { await document.fonts.load('40px Franklin'); film = await import('/film/film.js'); await wait(20); if (!film.default?.direct) throw new Error('film.js has no shots to direct. It has to end with `export default directed({ ... })`, see references/desk.md of the stickman skill.'); film.default.open(Number(new URLSearchParams(location.search).get('scale')) || 2 / 3) } catch (e) { $('wait').textContent = `The film does not open: ${e.message}`; $('saved').textContent = 'Not open'; throw e }
const F = film.default, D = F.direct, { list } = D, [W, H] = F.size
document.title = `${film.title || 'Film'} · Director's desk`; $('title').textContent = film.title || "Director's desk"; $('frame').style.setProperty('--shape', W / H); $('frame').style.setProperty('--ratio', `${W} / ${H}`)
const pic = $('picture'), view = el('canvas', { width: round((W * 2) / 3), height: round((H * 2) / 3) }); pic.prepend(view)
const P = new Player(F, view), ui = { tool: 'move', point: 'all', who: null, near: null, note: null, drag: null, draft: null }

// ---------------------------------------------------------------- changing things
/** The user's own direction, which is what is saved. The film shows it too, except while "Hold to compare" is held. */
let kept = D.state.data, comparing = false
const data = () => kept, over = (S) => data().shots[S.id] || {}
let past = [], future = [], began = null, saving = null, timer = 0
const project = () => { D.state.data = comparing ? { shots: {}, comments: [] } : kept; P.apply() }
const put = (d) => { kept = d; project() }
const begin = () => { began ??= data() }
/** Everything between begin() and commit() is one step back for Undo. */
const commit = () => { const was = began; began = null; if (was && was !== data()) { past.push(was); if (past.length > 300) past.shift(); future = []; later(); if (was.shots !== data().shots) queue([P.shot]) } show() }
const change = (f) => { const mine = !began; if (mine) begin(); f(); if (mine) commit() }
const empty = (o) => !o || !Object.keys(o).length
function set(S, f) {
  const s = { ...f({ ...over(S) }) }; for (const k in s) if (s[k] == null || (typeof s[k] === 'object' && !Array.isArray(s[k]) && empty(s[k])) || (Array.isArray(s[k]) && !s[k].length)) delete s[k]
  const shots = { ...data().shots, [S.id]: s }; if (empty(s)) delete shots[S.id]; put({ ...data(), shots })
}
const keys = (S) => [...D.keys(S)].sort((a, b) => a.u - b.u)
/** Changes the camera at the point chosen, or the whole flight alike. */
const camera = (f, S = P.shot) => set(S, (s) => ({ ...s, cam: keys(S).map((k, i) => (ui.point === 'all' || ui.point === i ? sane(f(k, i)) : k)) }))
const person = (key, patch, S = P.shot) => set(S, (s) => { const q = { ...s.cast?.[key], ...patch }; for (const k in q) if (q[k] === undefined) delete q[k]; const cast = { ...s.cast, [key]: q }; if (empty(q)) delete cast[key]; return { ...s, cast } })
const notes = (f) => put({ ...data(), comments: f(data().comments) })

/** The camera at this moment, said the way a camera point says it. */
function now(S = P.shot, t = P.t) {
  const k = D.flight(S)(t), K = keys(S), u = D.along(S, t), q = k.q, f = [-2 * (q.x * q.z + q.w * q.y), -2 * (q.y * q.z - q.w * q.x), -(1 - 2 * (q.x * q.x + q.y * q.y))], look = [k.p.x + f[0] * k.focus, k.p.y + f[1] * k.focus, k.p.z + f[2] * k.focus]
  let i = K.findIndex((x) => x.u >= u); if (i < 0) i = K.length - 1; const b = K[i], a = K[max(0, i - 1)], v = b.u > a.u ? (u - a.u) / (b.u - a.u) : 0, mix = (n) => a[n] + (b[n] - a[n]) * v
  if (ui.point !== 'all' && K[ui.point]) return K[ui.point]
  return { ...from({ az: mix('az') }, [k.p.x, k.p.y, k.p.z], look), fov: k.fov, roll: mix('roll'), u }
}
const whoIs = (key, S = P.shot) => { const q = D.now(S, key); return !q ? key : q.draw ? D.names[key] || q.name || key : D.people[q.who]?.name || q.who }
const isMan = (key, S = P.shot) => { const q = D.now(S, key); return q && !q.draw }
const castOf = (S = P.shot) => S.who.filter((k) => D.now(S, k))

// ---------------------------------------------------------------- saving, and what Claude writes meanwhile
const say = (s, bad) => { $('saved').textContent = s; $('saved').className = bad ? 'bad' : '' }
const later = () => { say('Saving…'); clearTimeout(timer); timer = setTimeout(save, 350) }
/** Somebody else wrote too: keep both. */
function take(theirs, mark) { const d = merge(base, data(), theirs), mine = JSON.stringify(d) !== JSON.stringify(theirs); base = theirs; known = mark; past = []; future = []; began &&= d; put(d); if (pressed) owed = 'all'; else { show(); strip() } return mine }
/** Every save has a name of its own, and says after which one it comes if that one's answer isn't there yet. */
const PAGE = Math.random().toString(36).slice(2), LIMIT = 60000; let count = 0, under = null, failed = false
const send = (body, closing) => fetch('/direction', { method: 'PUT', headers: { 'if-match': known, 'content-type': 'application/json', save: `${PAGE}-${++count}`, ...(under ? { after: under } : {}), ...(closing ? { closing: 'yes' } : {}) }, body, keepalive: !!closing })
async function save() {
  clearTimeout(timer); timer = 0; if (saving) await saving; const d = data(), body = JSON.stringify(d); if (body === JSON.stringify(base)) return say('Everything is saved')
  saving = (async () => {
    try {
      const asked = send(body); under = `${PAGE}-${count}`; const r = await asked; under = null
      if (r.status === 409) { if (take(await r.json(), r.headers.get('mark'))) timer = setTimeout(save, 50); return }
      if (!r.ok) throw new Error(r.status); failed = false; known = r.headers.get('mark'); base = d; say(data() === d ? 'Everything is saved' : 'Saving…')
    } catch { under = null; failed = true; say('Not saved: the desk was closed. Open it again; this page keeps your changes and tries on.', true); timer = setTimeout(save, 3000) }
  })(); await saving; saving = null
}
/** A new film while nobody is at work here simply appears; otherwise a button offers it. */
let touched = 0; for (const k of ['pointerdown', 'keydown', 'wheel']) addEventListener(k, () => { touched = performance.now() }, { capture: true, passive: true })
const again = () => { try { sessionStorage.at = P.t } catch { /* it starts at 0 */ } location.reload() }
const unsaved = () => { const body = JSON.stringify(data()); return body === JSON.stringify(base) ? null : new Blob([body]) }
/** The page goes away: what isn't written yet is sent at once, over a save under way too, and desk.py puts it together with what anybody else wrote. The browser finishes sending it, if it is small enough and the desk is there; otherwise it asks first. */
addEventListener('pagehide', () => { const body = unsaved(); if (body && body.size < LIMIT) { clearTimeout(timer); timer = 0; send(body, true).catch(() => {}) } })
addEventListener('beforeunload', (e) => { const body = unsaved(); if (body && (failed || body.size >= LIMIT)) e.preventDefault() })
setInterval(async () => {
  if (document.hidden || saving || timer || ui.drag) return
  try { const s = await (await fetch('/state')).json(); if (s.direction !== known && !saving && !timer) { const r = await fetch('/direction'); if (take(await r.json(), r.headers.get('mark'))) later() } if (s.film !== filmMark) { filmMark = s.film; if (performance.now() - touched > 15000 && !P.playing && !ui.draft && !document.querySelector('#notes textarea')?.value) { again(); return } $('news').hidden = false; $('news').replaceChildren('The film itself was changed. Your changes and comments stay.', el('button', { onclick: again }, 'Show the new one')) } } catch { /* the desk is closed; save() says so */ }
}, 2500)
const undo = () => { if (!past.length) return; future.push(data()); put(past.pop()); later(); show() }, redo = () => { if (!future.length) return; past.push(data()); put(future.pop()); later(); show() }
$('undo').onclick = undo; $('redo').onclick = redo
{ const back = () => { if (comparing) { comparing = false; project(); $('before').className = '' } }; $('before').onpointerdown = (e) => { e.target.setPointerCapture(e.pointerId); comparing = true; project(); $('before').className = 'on' }; $('before').onpointerup = $('before').onpointercancel = $('before').onlostpointercapture = back }

// ---------------------------------------------------------------- going somewhere
const pointAt = (S, i) => clamp(D.when(S, keys(S)[i].u), S.start + 0.001, S.end - 0.002)
function goto(t, { keep } = {}) { if (!keep) ui.point = 'all'; const S = P.shot; P.seek(t); if (P.shot !== S) { ui.who = null; if (!keep) ui.point = 'all' } show() }
const choose = (i) => { P.stop(); ui.point = i; if (i !== 'all') P.seek(pointAt(P.shot, i)); show() }
const select = (key) => { if (ui.who !== key) { ui.who = key; show() } }

// ---------------------------------------------------------------- the tools on the picture
const TOOLS = { move: ['Move people', 'V', 'Drag a person or a thing to another place. Drag beside them to turn the camera. Scroll to zoom.'], turn: ['Turn camera', 'T', 'Drag to go round the scene: left and right, higher and lower. Scroll to zoom.'], slide: ['Slide camera', 'S', 'Drag to move the camera sideways, up and down without turning it. Scroll to zoom.'], note: ['Comment', 'C', 'Click the spot you mean and write what should be different.'] }
const tool = (k) => { ui.tool = k; if (k === 'note') P.stop(); show() }
for (const [k, [name, key]] of Object.entries(TOOLS)) $('tools').append(el('button', { id: `tool-${k}`, class: k === 'note' ? 'note' : '', onclick: () => tool(k) }, name, el('kbd', {}, key)))
const spot = (e) => { const r = pic.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
const inside = (e) => e.target.closest('#write, .pin')

/** Drags somebody across the floor, as far as the hand goes on the picture. up: lift them instead. */
function carry(key, dx, dy, up) {
  const S = P.shot, c = now(), E = eye(c), p = D.place(S, key, P.t), d = [p[0] - E[0], p[1] + 1.2 - E[1], p[2] - E[2]], flat = hypot(d[0], d[2]) || 1, s = tall(c.fov, hypot(...d)), { right } = axes(c), away = [d[0] / flat, d[2] / flat], steep = min(5, 1 / max(0.05, sin(abs(atan2(E[1] - p[1], flat)))))
  const go = up ? [right[0] * dx * s * (W / H), -dy * s, right[2] * dx * s * (W / H)] : [right[0] * dx * s * (W / H) - away[0] * dy * s * steep, 0, right[2] * dx * s * (W / H) - away[1] * dy * s * steep]
  const at = D.now(S, key).pos || [[0, 0, 0], [0, 0, 0]], n = keys(S).length - 1, r = (x) => round(x * 1e3) / 1e3
  person(key, { pos: at.map((q, i) => (ui.point === 'all' || (ui.point !== 0 && ui.point !== n) || (ui.point === 0) === (i === 0) ? q.map((x, j) => r(x + go[j])) : q)) })
}
const slide = (dx, dy) => { const c = now(), s = tall(c.fov, c.dist), { right, up } = axes(c), d = right.map((x, i) => -x * dx * s * (W / H) + up[i] * dy * s); camera((k) => shift(k, d)) }
const spin = (dx, dy) => camera((k) => turn(k, -dx * 130, dy * 110))

pic.oncontextmenu = (e) => e.preventDefault()
pic.onpointerdown = (e) => {
  if (inside(e)) return; if (ui.draft) { closeDraft(); return }
  const [x, y] = spot(e), grip = e.target.dataset.grip, was = P.playing; P.stop(); if (was) { show(); return } e.preventDefault(); document.activeElement?.blur?.()
  const hit = grip ? { key: ui.who } : P.pick(x, y); if (ui.tool === 'note') return openDraft(x, y, hit?.key)
  const how = grip || (e.button === 2 || e.altKey ? 'slide' : ui.tool === 'move' ? (hit ? 'carry' : 'turn') : ui.tool); if (hit && how === 'carry') select(hit.key)
  pic.setPointerCapture(e.pointerId); begin(); ui.drag = { how, key: hit?.key, x, y, x0: x, y0: y, moved: false, free: !hit && !grip }; P.held = true; $('map').hold = mapBounds(); pic.classList.add('busy')
}
pic.onpointermove = (e) => {
  const [x, y] = spot(e), d = ui.drag
  if (!d) { if (!P.playing && !inside(e) && ui.tool !== 'slide') { ui.at = [x, y]; if (!ui.look) ui.look = requestAnimationFrame(() => { ui.look = 0; if (ui.drag || !ui.at) return; const key = P.pick(...ui.at)?.key ?? null; if (key !== ui.near) { ui.near = key; pic.classList.toggle('over', !!key && ui.tool === 'move'); marks() } }) } return }
  if (!d.moved && hypot((x - d.x0) * 9, (y - d.y0) * 16) < 0.07) return; if (!d.moved) { d.moved = true; d.x = d.x0; d.y = d.y0 }
  const dx = x - d.x, dy = y - d.y; d.x = x; d.y = y; if (!dx && !dy) return
  if (d.how === 'carry') carry(d.key, dx, dy, e.shiftKey); else if (d.how === 'slide') slide(dx, dy); else if (d.how === 'turn') spin(dx, dy)
  else if (d.how === 'size') person(d.key, { size: round(1000 * clamp((D.now(P.shot, d.key).size ?? 1) * exp((dx * 0.5 - dy) * 2.2), 0.25, 4)) / 1000 }); else if (d.how === 'face') person(d.key, { dir: round(wrap(D.dir(P.shot, d.key, P.t) + dx * 300)) })
  live()
}
pic.onpointerup = pic.onpointercancel = () => { const d = ui.drag; if (!d) return; ui.drag = null; P.held = false; $('map').hold = null; pic.classList.remove('busy'); if (!d.moved && d.free && ui.tool === 'move') ui.who = null; commit() }
pic.onpointerleave = () => { ui.at = null; if (ui.near && !ui.drag) { ui.near = null; marks() } }
{ let idle = 0; pic.addEventListener('wheel', (e) => { if (e.target.closest('#write')) return; e.preventDefault(); P.stop(); begin(); P.held = true; camera((k) => zoom(k, exp(clamp(e.deltaY * (e.ctrlKey ? 0.012 : e.deltaMode ? 0.04 : 0.0016), -0.25, 0.25)))); live(); clearTimeout(idle); idle = setTimeout(() => { P.held = false; commit() }, 260) }, { passive: false }) }

// ---------------------------------------------------------------- what lies over the picture
const pc = (x) => `${(x * 100).toFixed(2)}%`
function marks() {
  const out = []; if (!P.playing) {
    const frame = (key, cls, ...inside) => { const b = P.box(key); if (b) out.push(el('div', { class: cls, style: `left:${pc(b[0])};top:${pc(b[1])};width:${pc(b[2] - b[0])};height:${pc(b[3] - b[1])}` }, el('b', { style: b[1] < 0.03 ? 'bottom:auto;top:4px;left:4px' : null }, whoIs(key)), ...inside)) }
    if (ui.near && ui.near !== ui.who) frame(ui.near, 'box near')
    if (ui.who && ui.tool === 'move') frame(ui.who, 'box', el('span', { class: 'handle size', 'data-grip': 'size', title: 'Drag: bigger or smaller' }, '⤢'), isMan(ui.who) ? el('span', { class: 'handle turn', 'data-grip': 'face', title: 'Drag: turn round' }, '↻') : null)
    data().comments.forEach((c, i) => { if (c.x != null && abs(c.t - P.t) < 0.3) out.push(el('button', { class: `pin${c.done ? ' done' : ''}${ui.note === c.id ? ' on' : ''}`, style: `left:${pc(c.x)};top:${pc(c.y)}`, title: c.text, onclick: () => { ui.note = c.id; show() } }, String(i + 1))) })
  }
  $('over').replaceChildren(...out)
}

// ---------------------------------------------------------------- comments
const closeDraft = () => { ui.draft?.remove(); ui.draft = null }
function addNote(o, text) { const S = P.shot, id = `c${Date.now().toString(36)}`; change(() => notes((C) => [...C, { id, shot: S.id, u: round(((P.t - S.start) / (S.end - S.start)) * 1000) / 1000, t: round(P.t * 100) / 100, ...o, text, by: 'user', made: new Date().toISOString() }].sort((a, b) => a.t - b.t))); ui.note = id; show() }
function openDraft(x, y, key) {
  closeDraft(); const box = el('textarea', { placeholder: key ? `What about ${whoIs(key)}?` : 'What should be different here?', 'aria-label': 'Your comment' }), done = () => { const s = box.value.trim(); closeDraft(); if (s) addNote({ x: round(x * 1000) / 1000, y: round(y * 1000) / 1000, ...(key ? { who: key } : {}) }, s) }
  box.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') closeDraft(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done() } }
  ui.draft = el('div', { id: 'write', style: `left:${pc(clamp(x, 0.02, 0.45))};${y > 0.7 ? `bottom:${pc(1 - y + 0.02)}` : `top:${pc(y + 0.02)}`}` }, box, el('div', { class: 'row' }, el('button', { onclick: closeDraft }, 'Cancel'), el('button', { class: 'primary', onclick: done }, 'Add comment'))); pic.append(ui.draft); box.focus()
}
function notesPanel() {
  const C = data().comments, S = P.shot, old = $('notes').querySelector('textarea'), box = el('textarea', { placeholder: 'What is wrong in this shot?', 'aria-label': 'Comment about this shot' }); if (old) { if (old === document.activeElement) return $('notes').querySelector('.list').replaceChildren(...cards()); box.value = old.value }
  const add = () => { const s = box.value.trim(); if (s) { box.value = ''; box.blur(); addNote({}, s) } }; box.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') box.blur(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add() } }
  function cards() { return C.map((c, i) => { const X = list.find((s) => s.id === c.shot), at = X ? X.start + c.u * (X.end - X.start) : c.t, edit = (o) => change(() => notes((Q) => Q.map((q) => (q.id === c.id ? { ...q, ...o } : q))))
    return el('div', { class: `comment${c.shot === S.id ? ' here' : ''}${c.done ? ' done' : ''}`, onclick: () => { P.stop(); ui.note = c.id; goto(clamp(at, X?.start + 0.001 || 0, (X?.end || D.end) - 0.002)) } }, el('div', { class: 'meta' }, `${i + 1} · shot ${X ? X.i + 1 : '?'} · ${secs(at)}`, el('button', { title: c.done ? 'Not done after all' : 'This is done', onclick: (e) => { e.stopPropagation(); edit({ done: !c.done }) } }, c.done ? 'Reopen' : 'Done'), el('button', { title: 'Delete this comment', onclick: (e) => { e.stopPropagation(); change(() => notes((Q) => Q.filter((q) => q.id !== c.id))) } }, 'Delete')), el('p', {}, c.text), c.reply ? el('p', { class: 'reply' }, c.reply) : null) }) }
  $('notes').replaceChildren(el('h2', {}, C.length ? `Comments (${C.filter((c) => !c.done).length} open)` : 'Comments'), el('div', { class: 'write' }, box, el('div', { class: 'row' }, el('button', { id: 'right', onclick: () => change(() => set(P.shot, (s) => ({ ...s, ok: s.ok ? undefined : true }))) }, 'This shot is right'), el('button', { class: 'primary', onclick: add }, 'Add comment'))), el('div', { class: 'list' }, ...cards()))
}

/** The user has looked at this shot and wants it as it is. */
const right = () => { const b = $('right'), ok = !!over(P.shot).ok; if (b) { b.className = ok ? 'yes' : ''; b.textContent = ok ? '✓ This shot is right' : 'This shot is right' } }

// ---------------------------------------------------------------- the camera panel
const SLIDERS = [
  ['Turn', -180, 180, 1, (c) => wrap(c.az), (k, v, c) => ({ ...k, az: k.az + near(v, wrap(c.az)) - wrap(c.az) }), (v) => `${round(v)}°`], ['Height', -25, 86, 1, (c) => c.el, (k, v, c) => ({ ...k, el: k.el + v - c.el }), (v) => `${round(v)}°`],
  ['Zoom', -3.3, 0, 0.01, (c) => -log(c.dist), (k, v, c) => ({ ...k, dist: k.dist * exp(-v - log(c.dist)) }), (v) => exp(-v).toFixed(1)], ['Wide lens', 20, 85, 1, (c) => c.fov, (k, v, c) => ({ ...k, fov: k.fov + v - c.fov }), (v) => `${round(v)}°`], ['Tilt', -30, 30, 1, (c) => c.roll || 0, (k, v, c) => ({ ...k, roll: (k.roll || 0) + v - (c.roll || 0) }), (v) => `${round(v)}°`],
].map(([name, lo, hi, step, get, put_, text]) => {
  const input = el('input', { type: 'range', min: String(lo), max: String(hi), step: String(step), 'aria-label': name }), out = el('output'), row = el('label', { class: 'slider' }, name, input, out); $('sliders').append(row)
  input.oninput = () => { P.stop(); begin(); P.held = true; const c = now(), v = Number(input.value); camera((k) => put_(k, v, c)); out.textContent = text(v); live(input) }; input.onchange = () => { P.held = false; input.blur(); commit() }
  return (c, not) => { const v = get(c); if (input !== not) input.value = v; out.textContent = text(v) }
})
/** How fast the camera goes. Changed while the shot plays, it is seen at once. */
const MOTIONS = { even: ['Even', 'The same speed all the way'], out: ['Ease out', 'Starts fast, then slows down softly'], in: ['Ease in', 'Starts slowly, then gets faster'], both: ['Ease in and out', 'Starts slowly, ends slowly'] }
const pace = (patch, S = P.shot) => set(S, (s) => { const m = { ...D.pace(S), ...patch }, film_ = { wait: 0, speed: 1, motion: 'even', ...S.move }; return { ...s, move: Object.keys(m).every((k) => m[k] === film_[k]) ? undefined : m } })
const PACE = [['Speed', -2, 2, 0.05, (m) => log2(m.speed), (v) => ({ speed: round(100 * 2 ** v) / 100 }), (v) => `${(2 ** v).toFixed(2)}×`], ['Wait first', 0, 3, 0.05, (m) => m.wait, (v) => ({ wait: v }), (v) => `${v.toFixed(2)} s`]].map(([name, lo, hi, step, get, to, text]) => {
  const input = el('input', { type: 'range', min: String(lo), max: String(hi), step: String(step), 'aria-label': `Camera: ${name}` }), out = el('output'), row = el('label', { class: 'slider' }, name, input, out); $('pace').append(row)
  input.oninput = () => { begin(); P.held = true; ui.point = 'all'; pace(to(Number(input.value))); paceShow(input) }; input.onchange = () => { P.held = false; input.blur(); commit() }
  return (m, not) => { const v = get(m); if (input !== not) input.value = v; out.textContent = text(v) }
})
function paceShow(not) {
  const S = P.shot, m = D.pace(S), long = S.end - S.start, far = D.along(S, S.end); for (const f of PACE) f(m, not)
  $('arrives').textContent = keys(S).length < 2 ? 'The camera stands still in this shot.' : far < 0.995 ? `It gets ${round(far * 100)}% of the way before the shot ends.` : `It arrives after ${(D.when(S, 0.995) - S.start).toFixed(1)} s. The shot is ${long.toFixed(1)} s long.` + (ui.point === 'all' && keys(S).some((k) => k.ease) ? ' Parts of this move have a motion of their own: choose a point above to change it.' : '')
}
$('watch').onclick = () => { const S = P.shot; P.stop(); P.loop = true; $('loop').setAttribute('aria-pressed', true); goto(S.start + 0.001); P.play() }
/** The person a view is about: whoever is selected, or else the one the camera looks at. */
const star = (S = P.shot) => { if (ui.who && D.now(S, ui.who)) return ui.who; const c = now(S), near_ = (k) => { const p = D.place(S, k, P.t); return hypot(p[0] - c.look[0], p[2] - c.look[2]) }; const all = castOf(S).filter((k) => !D.now(S, k).hide), men = all.filter((k) => isMan(k, S)); return (men.length ? men : all).sort((a, b) => near_(a) - near_(b))[0] }
/** Frames somebody, from where the camera already stands. The whole shot: it stays with them and comes a little closer. */
function frame(height, tallness) {
  const S = P.shot, key = star(S); if (!key) return; const c = now(S), size = D.now(S, key).size ?? 1, dist = (tallness * size) / (2 * tan((c.fov * rad) / 2)), at = (t) => { const p = D.place(S, key, t); return [p[0], p[1] + height * size, p[2]] }
  if (ui.point !== 'all') return camera((k) => ({ ...k, look: at(pointAt(S, ui.point)), dist, el: min(k.el, 14) }))
  set(S, (s) => ({ ...s, cam: [0, 1].map((u) => sane({ ...c, el: min(c.el, 14), u, look: at(D.when(S, u)), dist: dist * (u ? 0.94 : 1.08) })) }))
}
function everyone() {
  const S = P.shot, c = now(S), who = castOf(S).filter((k) => !D.now(S, k).hide); if (!who.length) return; const pts = who.map((k) => D.place(S, k, P.t)), mid = [0, 2].map((i) => (min(...pts.map((p) => p[i])) + max(...pts.map((p) => p[i]))) / 2), { right } = axes(c), side = max(...pts.map((p) => abs((p[0] - mid[0]) * right[0] + (p[2] - mid[1]) * right[2]))) + 1.25, closer = max(...pts.map((p) => (p[0] - mid[0]) * -right[2] + (p[2] - mid[1]) * right[0]))
  const dist = max((2 * side) / (W / H), 4.6) / (2 * tan((c.fov * rad) / 2)) + closer; camera((k) => ({ ...k, look: [mid[0], 1.6, mid[1]], dist }))
}
const VIEWS = { 'Close on face': () => frame(2.5, 2.3), 'Upper body': () => frame(2.05, 3.5), 'Whole person': () => frame(1.55, 5.2), Everybody: everyone, 'Eye level': () => camera((k) => ({ ...k, el: 4 })), 'From above': () => camera((k) => ({ ...k, el: 48 })), 'From below': () => camera((k) => ({ ...k, look: [k.look[0], max(k.look[1], 2.9), k.look[2]], el: -40 })), 'Other side': () => camera((k) => ({ ...k, az: k.az + 180 })), 'In front of them': () => { const S = P.shot, key = star(S); if (key) { const a = D.dir(S, key, P.t), c = now(S); camera((k) => ({ ...k, az: k.az + near(a, c.az) - c.az })) } } }
for (const [name, f] of Object.entries(VIEWS)) $('views').append(el('button', { onclick: () => { P.stop(); change(f) } }, name))
/** How the camera moves through the shot, from the picture that is on now. */
const two = (a, b) => () => { const S = P.shot, c = now(S); ui.point = 'all'; set(S, (s) => ({ ...s, cam: [a, b].map((f, u) => sane({ ...f(c), u })) })) }, aside = (d) => (c) => shift(c, axes(c).right.map((x) => x * d * c.dist * 0.16)), it = (c) => c
const TRIPS = { Still: two(it, it), 'Push in': two((c) => zoom(c, 1.16), (c) => zoom(c, 0.84)), 'Pull out': two((c) => zoom(c, 0.84), (c) => zoom(c, 1.16)), 'Slide left': two(aside(1), aside(-1)), 'Slide right': two(aside(-1), aside(1)), 'Circle left': two((c) => turn(c, 16, 0), (c) => turn(c, -16, 0)), 'Circle right': two((c) => turn(c, -16, 0), (c) => turn(c, 16, 0)), Rise: two((c) => turn(c, 0, -4), (c) => turn(c, 0, 16)) }
for (const [name, f] of Object.entries(TRIPS)) $('trips').append(el('button', { onclick: () => { P.stop(); change(f) } }, name))
function addPoint() { const S = P.shot, c = now(S), u = D.along(S, P.t), K = keys(S); if (K.some((k) => abs(k.u - u) < 0.06)) { $('hint').textContent = 'There is a camera point here already. Move the white line first, then add one.'; return } const P2 = sane({ look: c.look, dist: c.dist, az: c.az, el: c.el, fov: c.fov, roll: c.roll || 0, u: round(u * 1000) / 1000 }); change(() => set(S, (s) => ({ ...s, cam: [...K, P2].sort((a, b) => a.u - b.u) }))); choose(keys(S).findIndex((k) => k.u === P2.u)) }
function cameraPanel(not) {
  const S = P.shot, K = keys(S), c = now(S), chip = (name, on, f, title) => el('button', { class: on ? 'on' : '', onclick: f, title }, name); for (const f of SLIDERS) f(c, not); if (not) return
  $('points').replaceChildren(chip('Whole shot', ui.point === 'all', () => choose('all'), 'The whole move changes alike'), ...K.map((k, i) => chip(i === 0 ? 'Start' : i === K.length - 1 ? 'End' : K.length === 3 ? 'Middle' : `Middle ${i}`, ui.point === i, () => choose(i), 'Only this moment changes')), chip('+ Point here', false, addPoint, 'Another camera point at the white line'), ...(ui.point !== 'all' && ui.point > 0 && ui.point < K.length - 1 ? [chip('Remove point', false, () => { const i = ui.point; ui.point = 'all'; change(() => set(S, (s) => ({ ...s, cam: K.filter((_, j) => j !== i) }))) })] : []))
  const light = D.mood(S); $('moods').replaceChildren(...D.lights.map((m) => chip(m[0].toUpperCase() + m.slice(1), light === m, () => change(() => set(S, (s) => ({ ...s, mood: m === S.mood ? undefined : m }))))))
  const cut = over(S).cut ?? (S.hard ? 'hard' : 'soft'), plain = S.hard ? 'hard' : 'soft'; $('cuts').replaceChildren(...(S.i ? [['soft', 'Soft'], ['hard', 'Hard']].map(([k, n]) => chip(n, cut === k, () => change(() => set(S, (s) => ({ ...s, cut: k === plain ? undefined : k }))))) : [el('span', { class: 'quiet' }, 'The film starts here.')]))
  const part = ui.point !== 'all' && ui.point > 0 ? K[ui.point] : null, m = part ? part.ease || 'even' : D.pace(S).motion; $('motionof').textContent = part ? 'Motion on the way to this point' : 'Camera speed in this shot'
  $('motions').replaceChildren(...D.motions.map((k) => chip(MOTIONS[k][0], m === k, () => change(() => (part ? camera((q) => ({ ...q, ease: k === 'even' ? undefined : k })) : pace({ motion: k }))), MOTIONS[k][1]))); paceShow()
  $('resetcam').disabled = !over(S).cam && !over(S).move; $('resetshot').disabled = !Object.keys(over(S)).some((k) => k !== 'ok')
}
$('resetcam').onclick = () => { ui.point = 'all'; change(() => set(P.shot, (s) => ({ ...s, cam: undefined, move: undefined }))) }; $('resetshot').onclick = () => { ui.point = 'all'; ui.who = null; change(() => set(P.shot, ({ ok }) => ({ ok }))) }

// ---------------------------------------------------------------- the room from above
const map = $('map'), m = map.getContext('2d')
function mapBounds() {
  if (map.hold) return map.hold; const S = P.shot, pts = [...keys(S).flatMap((k) => { const e = eye(k); return [[e[0], e[2]], [k.look[0], k.look[2]]] }), ...castOf(S).map((k) => { const p = D.place(S, k, P.t); return [p[0], p[2]] })], X = pts.map((p) => p[0]), Z = pts.map((p) => p[1]), w = map.clientWidth || 232, h = map.clientHeight || 176
  const s = min((w - 34) / max(5, max(...X) - min(...X)), (h - 34) / max(4, max(...Z) - min(...Z)), 24), cx = (max(...X) + min(...X)) / 2, cz = (max(...Z) + min(...Z)) / 2; return { s, x: (v) => w / 2 + (v - cx) * s, z: (v) => h / 2 + (v - cz) * s, X: (p) => (p - w / 2) / s + cx, Z: (p) => (p - h / 2) / s + cz }
}
function mapDraw() {
  const r = devicePixelRatio || 1, w = map.clientWidth, h = map.clientHeight; if (!w) return; if (map.width !== round(w * r)) { map.width = round(w * r); map.height = round(h * r) } m.setTransform(r, 0, 0, r, 0, 0); m.clearRect(0, 0, w, h)
  const S = P.shot, B = mapBounds(), K = keys(S), R = D.room; if (R) { m.fillStyle = '#20242b'; m.strokeStyle = '#4d5462'; m.lineWidth = 1.5; m.beginPath(); m.rect(B.x(R.x[0]), B.z(R.z[0]), (R.x[1] - R.x[0]) * B.s, (R.z[1] - R.z[0]) * B.s); m.fill(); m.stroke() }
  const c = now(S), E = eye(c), a = atan2(c.look[0] - E[0], c.look[2] - E[2]), half = Math.atan(tan((c.fov * rad) / 2) * (W / H)), far = c.dist * 1.3; m.fillStyle = '#ffb02e26'; m.beginPath(); m.moveTo(B.x(E[0]), B.z(E[2])); for (const q of [-half, half]) m.lineTo(B.x(E[0] + sin(a + q) * far), B.z(E[2] + cos(a + q) * far)); m.fill()
  for (const key of castOf(S)) { const q = D.now(S, key), p = D.place(S, key, P.t), x = B.x(p[0]), z = B.z(p[2]), on = key === ui.who; if (q.hide) continue; m.fillStyle = on ? '#ffb02e' : q.draw ? '#7c8494' : '#ebe9e4'; if (q.draw) m.fillRect(x - 3.5, z - 3.5, 7, 7); else { m.beginPath(); m.arc(x, z, on ? 6 : 5, 0, 7); m.fill(); m.strokeStyle = m.fillStyle; m.lineWidth = 2; m.beginPath(); m.moveTo(x, z); m.lineTo(x + sin(D.dir(S, key, P.t) * rad) * 10, z + cos(D.dir(S, key, P.t) * rad) * 10); m.stroke() } }
  m.strokeStyle = '#ffb02e'; m.lineWidth = 1.5; m.setLineDash([3, 3]); m.beginPath(); K.forEach((k) => { const e = eye(k); m.lineTo(B.x(e[0]), B.z(e[2])) }); m.stroke(); m.setLineDash([])
  K.forEach((k, i) => { const e = eye(k), b = atan2(k.look[0] - e[0], k.look[2] - e[2]), on = ui.point === 'all' || ui.point === i; m.save(); m.translate(B.x(e[0]), B.z(e[2])); m.rotate(-b); m.globalAlpha = on ? 1 : 0.5; m.fillStyle = '#ffb02e'; m.beginPath(); m.roundRect(-5, -7, 10, 10, 2); m.moveTo(-5, 8); m.lineTo(0, 2); m.lineTo(5, 8); m.fill(); m.restore(); m.fillStyle = '#ebe9e4'; m.font = '600 10px -apple-system, sans-serif'; m.textAlign = 'center'; if (K.length > 1 && (i === 0 || i === K.length - 1)) m.fillText(i ? 'End' : 'Start', clamp(B.x(e[0]), 16, w - 16), B.z(e[2]) + (B.z(e[2]) > h - 24 ? -12 : 21)) })
  const x = B.x(c.look[0]), z = B.z(c.look[2]); m.strokeStyle = '#ffb02e'; m.lineWidth = 2; m.beginPath(); m.moveTo(x - 5, z); m.lineTo(x + 5, z); m.moveTo(x, z - 5); m.lineTo(x, z + 5); m.stroke()
}
function mapHit(x, y) {
  const S = P.shot, B = mapBounds(), c = now(S), at = []; keys(S).forEach((k, i) => { const e = eye(k); at.push({ cam: i, d: hypot(B.x(e[0]) - x, B.z(e[2]) - y) - (ui.point === i ? 4 : 1) }) }); for (const key of castOf(S)) { const p = D.place(S, key, P.t); if (!D.now(S, key).hide) at.push({ who: key, d: hypot(B.x(p[0]) - x, B.z(p[2]) - y) }) } at.push({ look: true, d: hypot(B.x(c.look[0]) - x, B.z(c.look[2]) - y) + 1 })
  const q = at.sort((a, b) => a.d - b.d)[0]; return q && q.d < 13 ? q : null
}
const mapAt = (e) => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
map.onpointerdown = (e) => { const [x, y] = mapAt(e), q = mapHit(x, y); if (!q) return; P.stop(); e.preventDefault(); if (q.who) select(q.who); if (q.cam != null && ui.point !== 'all' && ui.point !== q.cam) choose(q.cam); map.setPointerCapture(e.pointerId); begin(); map.hold = mapBounds(); ui.drag = { ...q, x, y }; P.held = true }
map.onpointermove = (e) => {
  const [x, y] = mapAt(e), d = ui.drag; if (!d || !map.hold) { map.style.cursor = mapHit(x, y) ? 'grab' : 'default'; return } const s = map.hold.s, dx = (x - d.x) / s, dz = (y - d.y) / s; d.x = x; d.y = y; if (!dx && !dz) return
  if (d.who) { const at = D.now(P.shot, d.who).pos || [[0, 0, 0], [0, 0, 0]], n = keys(P.shot).length - 1; person(d.who, { pos: at.map((q, i) => (ui.point === 'all' || (ui.point !== 0 && ui.point !== n) || (ui.point === 0) === (i === 0) ? [q[0] + dx, q[1], q[2] + dz] : q)) }) }
  else if (d.look) camera((k) => from(k, eye(k), [k.look[0] + dx, k.look[1], k.look[2] + dz])); else camera((k) => { const q = eye(k); return from(k, [q[0] + dx, q[1], q[2] + dz], k.look) })
  live()
}
map.onpointerup = map.onpointercancel = () => { if (!map.hold) return; map.hold = null; ui.drag = null; P.held = false; commit() }

// ---------------------------------------------------------------- the people panel
/** Draws somebody into a little square. head: only the head. */
function sketch(cv, ch, move, t, { head, flip } = {}) { const n = cv.width, c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, n, n); const s = head ? n / 1.5 : n / 4.2; c.setTransform(flip ? -s : s, 0, 0, s, n / 2, head ? n * 0.5 + s * 2.52 : n * 0.95); try { act(c, ch, move, t) } catch (e) { console.warn(e) } return cv }
const small = (n = 116) => el('canvas', { width: n, height: n })
/** Somebody as they look in the picture now. */
function mini(key) {
  const S = P.shot, q = D.now(S, key), cv = small(), card = P.see.shot === S && P.card(key), b = card && P.ink(card).box; if (!b) { if (!q.draw) sketch(cv, D.people[q.who], 'stand', 0.5); return cv }
  const X = b[0] * card.cv.width, Y = b[1] * card.cv.height, w = (b[2] - b[0]) * card.cv.width, h = (b[3] - b[1]) * card.cv.height, s = 104 / max(w, h); cv.getContext('2d').drawImage(card.cv, X, Y, w, h, 58 - (w * s) / 2, 58 - (h * s) / 2, w * s, h * s); return cv
}
function picker(title, near_, tiles, then) {
  const box = $('picker'), shut = () => { box.hidden = true; removeEventListener('pointerdown', away, true) }, away = (e) => { if (!box.contains(e.target)) shut() }; let spin_ = 0
  box.replaceChildren(el('header', {}, el('b', {}, title), el('button', { onclick: shut }, 'Close')), el('div', { class: 'grid' }, ...tiles.map(({ id, name, draw, on }) => { const cv = small(160), b = el('button', { class: on ? 'on' : '', onclick: () => { cancelAnimationFrame(spin_); shut(); then(id) } }, cv, name); draw?.(cv, 0.9); b.onpointerenter = () => { const t0 = performance.now(), go = () => { draw?.(cv, (performance.now() - t0) / 1000); if (!box.hidden) spin_ = requestAnimationFrame(go) }; cancelAnimationFrame(spin_); go() }; b.onpointerleave = () => cancelAnimationFrame(spin_); return b })))
  box.hidden = false; box.scrollTop = 0; const r = near_.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight; box.style.left = `${clamp(r.left - w - 10, 12, innerWidth - w - 12)}px`; box.style.top = `${clamp(r.top - 40, 12, innerHeight - h - 12)}px`; addEventListener('pointerdown', away, true); box.shut = shut
}
const people = (now_) => Object.entries(D.people).map(([id, ch]) => ({ id, name: ch.name || id, on: id === now_, draw: (cv, t) => sketch(cv, ch, 'stand', t) }))
const moveName = (a) => (Array.isArray(a) ? a.map(([, x]) => moveName(x)).filter((x, i, all) => x !== all[i - 1]).join(', then ') : typeof a === 'string' ? D.moves[a]?.label || a : a?.label || 'Made for this shot')
const LOOKS = { bored: 'Bored', calm: 'Calm', side: 'Looks aside', smirk: 'Smirk', smug: 'Smug', wide: 'Wide eyes', shock: 'Shock', panic: 'Panic', strain: 'Strain', puff: 'Out of breath', tender: 'Tender', whisper: 'Whisper' }
function add(b) { const S = P.shot, taken = (over(S).added || []).map((g) => g.key), key = Array.from({ length: D.guests }, (_, i) => `g${i}`).find((k) => !taken.includes(k)); if (!key) { $('hint').textContent = `A shot holds ${D.guests} added people at most.`; return } picker('Who comes in?', b, people(), (who) => { const c = now(S), { right } = axes(c); const half = (tall(c.fov, c.dist) * (W / H)) / 2, others = castOf(S).filter((k) => !D.now(S, k).hide).map((k) => { const q = D.place(S, k, P.t); return (q[0] - c.look[0]) * right[0] + (q[2] - c.look[2]) * right[2] }); let at, best = -1e9
    for (const back of [0, 1.4]) for (let i = -3; i <= 3; i++) { const d = (i / 3) * max(0, half - 0.7), room = min(1.6, ...others.map((x) => abs(x - d))) - back * 0.3 - abs(d) * 0.05; if (room > best) { best = room; at = [c.look[0] + right[0] * d + right[2] * back, c.look[2] + right[2] * d - right[0] * back] } } // where the most room is in the picture, a step back if need be
    change(() => set(S, (s) => ({ ...s, added: [...(s.added || []), { key, who, act: 'stand', at: at.map((x) => round(x * 100) / 100), dir: round(wrap(c.az + 40)) }] }))); ui.tool = 'move'; ui.who = key; P.fresh = true; show() }) }
function personPanel() {
  const S = P.shot, key = ui.who, q = key && D.now(S, key), box = $('person'); if (!q) { box.replaceChildren(el('h2', {}, 'People and things'), el('p', { class: 'quiet', style: 'margin:0' }, 'Click somebody in the picture to change who they are, what they do, where they look and how big they are.')); return }
  const o = over(S).cast?.[key] || {}, guest = (over(S).added || []).some((g) => g.key === key), c = now(S), az = atan2(eye(c)[0] - D.place(S, key, P.t)[0], eye(c)[2] - D.place(S, key, P.t)[2]) / rad, pick = (name, sub, cv, f) => el('button', { class: 'pick', onclick: f }, cv, el('div', {}, name, el('span', {}, sub))), ch = D.people[q.who], parts = [el('h2', {}, whoIs(key))]
  if (!q.draw) {
    parts.push(pick('Character', ch?.name || q.who, sketch(small(), ch, 'stand', 0.5), (e) => picker('Who is it?', e.currentTarget, people(q.who), (who) => change(() => person(key, { who: !guest && who === S.cast[key].who ? undefined : who })))))
    parts.push(pick('What they do', moveName(q.act ?? 'stand'), mini(key), (e) => { const ids = [...new Set([...D.own, ...Object.keys(D.moves)])]; picker('What do they do?', e.currentTarget, [...(guest ? [] : [{ id: null, name: `As in the film: ${moveName(S.cast[key].act ?? 'stand')}`, on: !o.act, draw: (cv) => sketch(cv, ch, 'stand', 0.5) }]), ...ids.map((id) => ({ id, name: D.moves[id].label || id, on: o.act === id, draw: (cv, t) => sketch(cv, ch, D.moves[id], t % (D.moves[id].dur || 2)) }))], (id) => change(() => person(key, { act: id ?? undefined }))) }))
    const look = (f) => ({ f: () => ({ face: f, head: { turn: 0.3, front: true } }) }); parts.push(pick('Face', q.face ? LOOKS[q.face] || q.face : 'Goes with what they do', sketch(small(), ch, look(D.faces[q.face || 'calm']), 0.5, { head: true }), (e) => picker('Which face?', e.currentTarget, [{ id: null, name: 'Goes with what they do', on: !q.face, draw: (cv) => sketch(cv, ch, look(D.faces.calm), 0.5, { head: true }) }, ...Object.keys(D.faces).map((id) => ({ id, name: LOOKS[id] || id[0].toUpperCase() + id.slice(1), on: q.face === id, draw: (cv, t) => sketch(cv, ch, look(D.faces[id]), t, { head: true }) }))], (id) => change(() => person(key, { face: id ?? undefined })))))
    const a = wrap(D.dir(S, key, P.t) - az), ways = { Left: -90, Right: 90, 'To us': 0, Away: 180 }; parts.push(el('div', { class: 'label' }, 'They face'), el('div', { class: 'chips' }, ...Object.entries(ways).map(([n, d]) => el('button', { class: abs(wrap(a - d)) < (d % 180 ? 62 : 28) ? 'on' : '', onclick: () => change(() => person(key, { dir: round(wrap(az + d)) })) }, n))))
  }
  const size = el('input', { type: 'range', min: '-1.2', max: '1.2', step: '0.01', 'aria-label': 'Size' }), out = el('output', {}, `${round((q.size ?? 1) * 100)}%`); size.value = log(q.size ?? 1); size.oninput = () => { begin(); P.held = true; const v = abs(size.value) < 0.03 ? 1 : round(exp(Number(size.value)) * 1000) / 1000; person(key, { size: v }); out.textContent = `${round(v * 100)}%`; live() }; size.onchange = () => { P.held = false; commit() }; parts.push(el('label', { class: 'slider' }, 'Size', size, out))
  parts.push(el('div', { class: 'row' }, q.draw ? el('button', { class: q.flip ? 'on' : '', onclick: () => change(() => person(key, { flip: q.flip ? undefined : true })) }, 'Mirror') : null, guest ? el('button', { onclick: () => remove(key) }, 'Remove') : el('button', { onclick: () => remove(key) }, q.hide ? 'Show again' : 'Hide'), el('button', { disabled: empty(o), onclick: () => change(() => set(S, (s) => { const cast = { ...s.cast }; delete cast[key]; return { ...s, cast } })) }, 'Reset'))); box.replaceChildren(...parts)
}
function remove(key) { const S = P.shot; if ((over(S).added || []).some((g) => g.key === key)) { ui.who = null; change(() => set(S, (s) => { const cast = { ...s.cast }; delete cast[key]; return { ...s, cast, added: s.added.filter((g) => g.key !== key) } })) } else change(() => person(key, { hide: D.now(S, key).hide ? undefined : true })) }
function castPanel() { const S = P.shot; $('cast').replaceChildren(el('h2', {}, `In shot ${S.i + 1}`), ...castOf(S).map((key) => { const q = D.now(S, key); return el('button', { class: `who${q.hide ? ' hid' : ''}${ui.who === key ? ' on' : ''}`, onclick: () => { ui.tool = 'move'; ui.who = key; show() } }, mini(key), whoIs(key) + (q.hide ? ' (hidden)' : '')) }), el('button', { style: 'margin-top:8px', onclick: (e) => add(e.currentTarget) }, '+ Add a person')) }

// ---------------------------------------------------------------- the strip with all shots
const line = $('timeline'), left = (t) => pc(t / D.end), shotEls = [], cutEls = [], head = el('div', { id: 'head' }), flags = el('div')
for (const S of list) { const e = el('div', { class: 'shot', title: S.says || S.id }, el('i', {}, String(S.i + 1))); shotEls.push(e); line.append(e); if (S.i) { const c = el('div', { class: 'cut', title: 'Drag: this cut earlier or later' }); c.onpointerdown = (ev) => cutDown(ev, S, c); cutEls.push(c); line.append(c) } }
line.append(flags, head)
function strip() {
  for (const S of list) { const e = shotEls[S.i]; e.style.left = left(S.start); e.style.width = left(S.end - S.start); e.classList.toggle('on', S === P.shot); const { ok, ...changed } = over(S); e.firstChild.classList.toggle('mine', !empty(changed)); e.firstChild.classList.toggle('yes', !!ok); e.firstChild.textContent = `${S.i + 1}${ok ? ' ✓' : ''}`; if (S.i) cutEls[S.i - 1].style.left = left(S.start) }
  flags.replaceChildren(...data().comments.map((c) => { const S = list.find((s) => s.id === c.shot), t = S ? S.start + c.u * (S.end - S.start) : c.t; return el('button', { class: `flag${c.done ? ' done' : ''}`, style: `left:${left(t)}`, title: c.text, onpointerdown: (e) => { e.stopPropagation(); ui.note = c.id; goto(t) } }) }))
}
const timeAt = (e) => { const r = line.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * D.end }
line.onpointerdown = (e) => { line.setPointerCapture(e.pointerId); line.scrub = true; goto(timeAt(e)) }; line.onpointermove = (e) => { if (line.scrub) goto(timeAt(e)) }; line.onpointerup = line.onpointercancel = () => { line.scrub = false }
function cutDown(e, S, c) {
  e.stopPropagation(); e.preventDefault(); P.stop(); c.setPointerCapture(e.pointerId); begin(); ui.drag = { cut: S }; P.held = true; c.classList.add('on'); ui.point = 'all'; const lo = list[S.i - 1].start + 0.4, hi = S.end - 0.4, px = D.end / line.clientWidth
  c.onpointermove = (ev) => { let t = clamp(timeAt(ev), lo, hi); const w = D.words.reduce((a, x) => (abs(x.start - 0.05 - t) < abs(a - t) ? x.start - 0.05 : a), 1e9); if (abs(w - t) < px * 5) t = clamp(w, lo, hi); const d = round((t - S.base) * 1000) / 1000; set(S, (s) => ({ ...s, shift: abs(d) < 0.02 ? undefined : d })); P.seek(S.start + 0.002); show() }
  c.onpointerup = c.onpointercancel = () => { c.onpointermove = c.onpointerup = c.onpointercancel = null; c.classList.remove('on'); ui.drag = null; P.held = false; commit(); queue([S, list[S.i - 1]]) }
}
const queue = (some) => { for (const S of some) if (!P.thumbs.includes(S)) P.thumbs.push(S) }
P.on.thumb = (S, url) => { shotEls[S.i].style.backgroundImage = `url(${url})` }

// ---------------------------------------------------------------- play, the words, the clock
$('play').onclick = () => (P.playing ? P.stop() : (ui.point = 'all', P.play())); $('loop').onclick = () => { P.loop = !P.loop; P.only = P.shot; $('loop').setAttribute('aria-pressed', P.loop) }; $('caps').onclick = () => { P.text = !P.text; $('caps').setAttribute('aria-pressed', P.text); P.redraw() }
let shown = null, said = []
function time() {
  const S = P.shot; head.style.left = left(P.t); $('clock').textContent = `${secs(P.t)} / ${secs(D.end)} · shot ${S.i + 1} of ${list.length}`
  const k = `${S.id} ${S.start} ${S.end}`; if (k !== shown) { shown = k; const W_ = D.words.filter((w) => w.start >= S.start - 0.1 && w.start < S.end - 0.1); said = W_.map((w) => [w, el('span', { onclick: () => goto(w.start) }, `${w.w} `)]); $('line').replaceChildren(...said.map(([, e]) => e)); for (const s of list) shotEls[s.i].classList.toggle('on', s === S) }
  for (const [w, e] of said) e.className = P.t >= w.start - 0.02 ? (P.t < w.end ? 'now' : 'said') : ''
}
P.on.time = () => { const S = P.shot; time(); if (P.playing && S !== time.S && !pressed) { time.S = S; right(); if (ui.who) ui.who = null; castPanel(); personPanel(); cameraPanel() } if (P.playing) mapDraw() }
P.on.play = () => { $('play').textContent = P.playing ? 'Stop' : 'Play'; $('play').className = P.playing ? 'on' : ''; if (P.playing) { closeDraft(); ui.near = null } marks(); if (!P.playing) show() }
/** The little pictures of the people follow the film, but never while a button is held down: it would be gone before it is let go. */
let pressed = false, owed = false
const faces = () => { if (pressed) { owed ||= 'faces'; return } owed = false; castPanel(); if (ui.who && !ui.drag && !$('person').contains(document.activeElement)) personPanel() }
addEventListener('pointerdown', () => { pressed = true }, true); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => setTimeout(() => { pressed = false; const all = owed === 'all'; if (owed) faces(); if (all) { show(); strip() } }), true)
P.on.drawn = () => { marks(); mapDraw(); if (P.fine || P.fresh) { P.fresh = false; faces() } }

// ---------------------------------------------------------------- everything on the page
/** While something is dragged: only what follows the hand. */
function live(not) { cameraPanel(not || true); mapDraw(); marks() }
function show() {
  if (ui.who && !D.now(P.shot, ui.who)) ui.who = null; if (ui.point !== 'all' && ui.point >= keys(P.shot).length) ui.point = 'all'
  for (const k in TOOLS) $(`tool-${k}`).classList.toggle('on', ui.tool === k); pic.classList.toggle('slide', ui.tool === 'slide'); pic.classList.toggle('note', ui.tool === 'note'); $('hint').textContent = TOOLS[ui.tool][2]
  $('undo').disabled = !past.length; $('redo').disabled = !future.length; cameraPanel(); personPanel(); castPanel(); notesPanel(); right(); strip(); time(); marks(); mapDraw()
}
addEventListener('keydown', (e) => {
  if (e.target.closest?.('textarea, input:not([type=range])')) return; const k = e.key.toLowerCase(), cmd = e.metaKey || e.ctrlKey, go = (t) => { e.preventDefault(); P.stop(); goto(t) }
  if (cmd && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo() } if (cmd && k === 's') { e.preventDefault(); return save() } if (cmd || e.altKey) return
  if (k === ' ') { e.preventDefault(); $('play').click() } else if (k === 'escape') { if (!$('picker').hidden) $('picker').shut(); else if (ui.draft) closeDraft(); else { ui.who = null; ui.tool = 'move'; show() } }
  else if (k === 'arrowleft') go(P.t - (e.shiftKey ? 0.5 : 1 / 30)); else if (k === 'arrowright') go(P.t + (e.shiftKey ? 0.5 : 1 / 30)); else if (k === 'arrowup') go(list[max(0, P.shot.i - 1)].start + 0.001); else if (k === 'arrowdown') go(list[min(list.length - 1, P.shot.i + 1)].start + 0.001)
  else if ((k === 'delete' || k === 'backspace') && ui.who) remove(ui.who); else { const t = Object.entries(TOOLS).find(([, [, q]]) => q.toLowerCase() === k); if (t) tool(t[0]) }
})
addEventListener('click', (e) => { if (e.detail && e.target.closest?.('button')) document.activeElement?.blur?.() }) // so that space plays, whatever was clicked last
addEventListener('resize', () => { mapDraw(); marks() })

P.still(); try { P.t = clamp(Number(sessionStorage.at) || 0, 0, D.end - 0.01); delete sessionStorage.at } catch { /* from the start */ }
P.draw(2); $('wait').hidden = true; show(); say('Everything is saved'); queue(list); P.sound('/film/voice.wav', '/film/audio/voice.wav'); P.redraw(); P.tick()
globalThis.DESK = { P, D, ui, data, now, keys, save, bounds: mapBounds, get known() { return known } }
