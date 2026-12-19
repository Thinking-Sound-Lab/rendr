import type { Event, Race } from "./race.ts";

// Start only on a user gesture. The motor follows wheel speed through five gears.
export function engine() {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  const low = ctx.createBiquadFilter();
  low.frequency.value = 430;
  low.connect(master);
  const cylinders = [1, 1.012, 2, 3].map((ratio, i) => {
    const osc = ctx.createOscillator(),
      level = ctx.createGain();
    osc.type = i % 2 === 0 ? "sawtooth" : "triangle";
    level.gain.value = 0.056 / (i + 1);
    osc.connect(level).connect(low);
    osc.start();
    return { osc, ratio };
  });
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  const wind = ctx.createBufferSource(),
    air = ctx.createGain();
  wind.buffer = noise;
  wind.loop = true;
  wind.connect(air).connect(low);
  wind.start();

  function impact(event: Event) {
    const t = ctx.currentTime;
    const whoosh = event === "near miss" || event === "boost";
    const length = event === "crash" ? 0.65 : whoosh ? 0.42 : 0.19;
    const burst = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    burst.buffer = noise;
    filter.frequency.setValueAtTime(whoosh ? 540 : 1800, t);
    filter.frequency.exponentialRampToValueAtTime(whoosh ? 3200 : 100, t + length);
    gain.gain.setValueAtTime(whoosh ? 0.12 : 0.67, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    burst.connect(filter).connect(gain).connect(master);
    burst.start(t);
    burst.stop(t + length);
  }

  return {
    resume: () => {
      if (ctx.state === "suspended") void ctx.resume();
    },
    update(game: Race, muted: boolean) {
      const t = ctx.currentTime;
      const speed = game.player.v;
      const gear = Math.min(4, Math.floor(speed / 13));
      const rpm = 32 + speed * 3.7 - gear * 29;
      for (const { osc, ratio } of cylinders) osc.frequency.setTargetAtTime(rpm * ratio, t, 0.064);
      low.frequency.setTargetAtTime(310 + 10 * speed, t, 0.08);
      air.gain.setTargetAtTime(speed * 0.00086, t, 0.06);
      master.gain.setTargetAtTime(game.mode === "racing" && !muted ? 0.68 : 0, t, 0.03);
      if (!muted) game.events.forEach(impact);
    },
    close: () => void ctx.close(),
  };
}
