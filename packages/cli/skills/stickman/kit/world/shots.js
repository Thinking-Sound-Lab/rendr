// Cuts: one list of camera keys, several shots.
/** Several shots from one list of keys: a key with `cut` begins a new one. cut: how many frames the two pictures melt for (5 is what the references do); 0 is a hard cut.
 *  mood in such a key: the light from there on, for a shot in another place or at another hour.
 *  Every shot is a flight of its own that is already moving when it is first seen and still moving when it is last seen. fly: circle or glide.
 *  Gives { cuts: [{ t, melt }], at(t, shot), seen(t): [shot] or [shot, next, how much of the next] }. */
export function shots(keys, fly, { hand = 1, fps = 30 } = {}) {
  const S = []; for (const k of keys) { if (!S.length || k.cut != null) S.push([]); S.at(-1).push(k) }
  for (const s of S) for (let i = 1; i < s.length; i++) if (s[i].t < s[i - 1].t) throw new Error(`a camera key at ${s[i].t} s comes after one at ${s[i - 1].t} s in the same shot. Is its word said twice? at('years', { after: 20 })`)
  const cuts = S.slice(1).map((s) => ({ t: s[0].t, melt: s[0].cut === true ? 5 : s[0].cut })), way = S.map((s, i) => { if (s.length < 2 && S.length > 1) throw new Error(`the shot that begins at ${s[0].t} s has one key: give it a second one, so that the camera moves`); return fly(s, { hand, on: S.length > 1 ? 0.3 : 0 }) })
  const shot = (t) => { let i = 0; while (i < cuts.length && t >= cuts[i].t - 1e-6) i++; return i }
  return { cuts, mood: (i) => S.slice(0, i + 1).findLast((s) => s[0].cut != null && s[0].mood)?.[0].mood, at: (t, i = shot(t)) => way[i](t), shot, seen(t) { for (const [i, c] of cuts.entries()) { const w = (c.melt + 1) / fps, u = (t - c.t) / w + 0.5; if (c.melt && u > 0.001 && u < 0.999) return [i, i + 1, u * u * (3 - 2 * u)] } return [shot(t)] } }
}
