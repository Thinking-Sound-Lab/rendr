# spec.json

All times are **output frames** unless stated. Paths may use `~` or be relative to the working folder.

| field | meaning |
|---|---|
| `name` | export file name |
| `source`, `mic` | talking-head video; `mic` only if the good audio is a separate file already in sync |
| `fps`, `rate` | 30; speech speed-up, pitch kept (1.125) |
| `lufs` | final loudness, normally the reference's (about -14) |
| `canvas`, `picture` | frame size, and `[x,y,w,h]` of the picture in it. Boxed square: `[1080,1920]`, `[0,420,1080,1080]`. Full screen: `[0,0,1080,1920]` |
| `crop` | ffmpeg crop `w:h:x:y` of the source for talking shots, same shape as `picture` |
| `grade` | optional ffmpeg filter chain replacing the default warm, slightly contrasty grade |
| `opening` | `"flash"` = 6-frame burnt/inverted/blurred start. Leave out if the reference has none |
| `flashes` | frames with a white screenshot flash |
| `segments` | `[[source_second, frames], ...]` the dialogue cut. Their total is the length of the reel |
| `text_bottom` | px from the bottom of the picture to the type (62). For full screen use about 420 to clear the app's buttons |

## shots
`{"id","type","at":[start,end], ...}` in order, no gaps. Movement is `zoom:[from,to]` or `cam:[[frame,{props}],[frame,{props},"ease"],...]` with GSAP properties (`scale,x,y,xPercent,yPercent,rotationX,rotationY,rotationZ`). `origin` is the CSS point it zooms toward.

- **face**: from `source`, always in sync with the speech.
- **screen**: a demo filling the picture. `src`, `from` (seconds), `speed`, `vf` (crop, then scale larger than the picture so zooms stay sharp), `play` (frames to play, then hold the last frame). Zooms toward the top centre by default.
- **panel**: a demo crop as a floating rounded card in 3D over `wall`. `size` (default 1480x553, wider than the picture so the camera can travel), `top`. A good move: enter tilted (`rotationY -7`), settle for about 10 frames, travel across with `power3.inOut` over about 19 frames, keep drifting past the end of the shot.
- **tv**: the clip on an old TV against white. Crop the source to 4:3, `scale=1000:750`. Zoom 0.9 to 0.955 leaves room for type under it.
- **page**: `page` names a folder holding a small HyperFrames page. Gets a light CRT curve; `crt` overrides it (`{"curve","fringe","scan"}`).

## texts
`{"mode","end","lines":[{"style","size","words":[[frame,"text"],...]}]}`. `style` is `serif` (small italic) or `sans` (big, tight). `mode` `diff` inverts against the picture, `plain` is white. Set each frame to when the word is spoken; it fades up over about 5 frames and vanishes on `end`. `dim:[from,to,strength]` changes the dark floor behind it, `false` removes it.

## music
`{"file","start","outro_at","bass_out","under_voice_db","bass_trim_db"}`. `start`: second of the track to begin at. `outro_at`: frame where the bass should be gone; the mixer jumps a musical distance to the track's own quiet ending. `bass_out`: override if it finds the wrong spot. `under_voice_db`: 10 is present but clear, 7 is loud, 14 is quiet.

## sfx
`["kind", frame, {options}]`: `zap` (opening), `whoosh` (peaks on the frame; `d,g,pan,lo,hi`), `boom`, `click`, `shutter`, `pop`, `pen` (`d`), `chime` (`notes` as MIDI, choose from the track's key), `static` (`n` frames), `sweep` (`d`), `riser` (ends on the frame). `g` is loudness.
