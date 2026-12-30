// The words on the picture: one or two at a time, 10 % bigger on their first frame. list: [text, second]
import { picture } from './world/camera.js'
/** Puts words into groups by itself: one word at a time, a very short one joins its neighbour, never over a comma or a full stop. words: [{w, start, end}, ...] */
export function captions(words) {
  const W = words.map((x) => ({ w: x.w ?? x[0], start: x.start ?? x[1], end: x.end ?? x[2] })), out = [], n = (s) => s.replace(/[.,?!;:"\u201c\u201d'\u2019]/g, '').length; let i = 0, last = 0
  while (i < W.length) {
    const a = W[i], b = W[i + 1], two = b && !/[.,?!;:"\u201d]$/.test(a.w) && b.start - a.end < 0.12 && a.w.length + b.w.length <= 8 && Math.min(n(a.w), n(b.w)) <= 3 && b.end - a.start <= 0.6
    if (out.length && a.start - last > 0.45) out.push(['', last + 0.15]); out.push([two ? `${a.w} ${b.w}` : a.w, out.length ? a.start - 0.03 : -1]); last = (two ? b : a).end; i += two ? 2 : 1
  }
  return [...out, ['', last + 0.3]]
}
export function say(c, list, t, { fps = 30, y = 0.705, px = 82 } = {}) {
  const { W, H } = picture; const i = list.findLastIndex(([, s]) => t >= s - 0.02); if (i < 0) return; const [s, from] = list[i]; if (!s) return
  const f = Math.floor((t - from + 0.02) * fps), k = f <= 0 ? 1.1 : f === 1 ? 1.04 : 1
  c.save(); c.translate(W / 2, H * y); const s1 = k * W / 1080; c.scale(s1, s1); c.font = `${px}px Franklin`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.strokeStyle = '#000'; c.lineWidth = 17; c.strokeText(s, 3, 5); c.strokeText(s, 0, 0); c.fillStyle = '#fff'; c.fillText(s, 0, 0); c.restore()
}
/** Gives each group of words the second its first word is said, out of [[word, from, to], ...]. A group goes away only when nobody speaks for a third of a second. */
export function timed(groups, words) {
  const n = (s) => s.toLowerCase().replace(/[^a-z]/g, ''), out = []; let i = 0, last = 0
  for (const g of groups) {
    const from = i; let s = ''; while (s.length < n(g).length) s += n(words[i++][0]); if (s !== n(g)) throw new Error(`"${g}" is not what is said at ${words[from][1]} s`)
    if (words[from][1] - last > 0.34) out.push(['', last + 0.12]); out.push([g, from ? words[from][1] - 0.03 : -1]); last = words[i - 1][2]
  }
  return [...out, ['', last + 0.3]]
}
