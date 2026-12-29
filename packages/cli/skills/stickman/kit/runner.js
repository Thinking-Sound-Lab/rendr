// Runs in the browser scripts/film.py opens: asks for the job, draws, and sends the pictures back.
import { contact, everybody, faces, lineup, moves, wardrobe } from './sheet.js'
import { woman } from './people.js'

const send = (path, body) => fetch(path, { method: 'POST', body })
const picture = (cv, type = 'image/jpeg', q = 0.95) => new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('the picture is too big for this browser'))), type, q))
const tell = (s) => send('/log', String(s))
for (const k of ['log', 'warn', 'error']) { const was = console[k]; console[k] = (...a) => { was(...a); tell(a.map((x) => (typeof x === 'object' ? x?.stack || x?.type || 'an object' : x)).join(' ').slice(0, 600)) } }

const graphics = () => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) throw new Error('this browser has no WebGL 2'); const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown' }

async function sheets(job, M) {
  const who = M ? everybody(M) : [], one = (job.who && who.find(([id]) => id === job.who)) || who[0] || ['somebody', woman()]
  if (job.what !== 'moves' && job.what !== 'wardrobe' && !who.length) throw new Error('no people found: the file must export them, as in `export const hero = man({ SHIRT: "#b8553a" })`')
  const cv = { lineup: () => lineup(who), faces: () => faces(job.who ? [one] : who), moves: () => moves(one[1], job.names || undefined), wardrobe: () => wardrobe(one[1]) }[job.what]()
  await send('/picture', await picture(cv, 'image/png'))
}

async function main() {
  const job = await (await fetch('/job')).json()
  await document.fonts.load('40px Franklin')
  globalThis.FILM_URL = new URL(job.film || '/film/', location.href).href
  const M = job.film ? await import(job.film) : null
  if (job.kind === 'sheet') return sheets(job, M)
  const F = await M.default
  if (!F?.draw) throw new Error('the file must end with `export default film({ ... })`')
  F.open(job.scale || 1)
  await send('/about', JSON.stringify({ frames: F.frames, fps: F.fps, scenes: F.scenes, cuts: F.cuts, graphics: graphics() }))
  const o = { samples: job.samples || undefined, text: job.text !== false }
  if (job.kind === 'speeds') return send('/speeds', JSON.stringify(F.speeds()))
  const frames = await (await fetch('/frames')).json()
  if (job.kind === 'look') return send('/picture', await picture(contact(F, frames, { ...o, cols: job.cols || undefined, wide: job.wide || undefined })))
  for (const i of frames) await send(`/frame/${i}`, await picture(F.draw(i, o)))
}
main().then(() => send('/done', ''), (e) => send('/error', e?.stack || String(e)))
