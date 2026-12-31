# Music and sound

## Where the music comes from
Not from the reference: that track belongs to someone else, and lifting it out of their video doesn't change that. A reel that uses it can be muted, limited or taken down, above all when it promotes a product. Offer the user these, and use what they choose:

1. **A track they have the rights to**: their own, or one from a music library whose licence covers social posts. Put it in `music/`. Tell them what to look for, from the study of the reference: tempo, when the bass comes in, how it ends.
2. **No music in the file** (`"music": {}`), so they add the song from the app's own library when they post. The safest choice for a song they heard in someone else's reel.

```bash
python $S/music.py music/track.mp3        # where the bass enters and leaves, key, tempo
```

## Fitting it
Line up structure, not just length: the bass entering on the line that lands the hook, and dropping out for the closing line, is a large part of why a reference feels good. Move `start` until the bass entry falls on that line, and set `outro_at` to the start of the closing line. The mixer prints the second where it joined the two parts and how well they matched; tell the user to listen there.

## Levels
`mix.py` prints voice, music and effects in the band a phone plays. Music about 10 dB under voice is audible without hiding words. References often sit 18-20 dB under, which most people hear as "no music", so do not copy that number. `check.py` transcribes the final mix; every chosen line should be there.
