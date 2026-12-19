"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { controls, Held } from "./controls.ts";
import { Race, type Action, type Event } from "./race.ts";
import { engine } from "./sound.ts";
import { finish } from "./track.ts";

const calls: Record<Event, string> = {
  punch: "Punch!",
  kick: "Kick!",
  hit: "Hit!",
  crash: "Wipeout!",
  takedown: "Takedown  +32 nitro",
  "near miss": "Near miss  +15 nitro",
  boost: "Nitro!",
};

function readHud(game: Race) {
  return {
    mode: game.mode,
    hp: game.player.hp,
    speed: Math.round(game.player.v * 3.6),
    position: game.position,
    distance: game.player.s,
    time: game.time,
    nitro: game.player.nitro,
    boosting: game.player.boosting,
    takedowns: game.takedowns,
    fallen: game.player.fall > 0,
    hit: game.player.stagger > 0.35,
  };
}

export function Game() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const targets = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => new Race());
  const race = useRef(initial);
  const held = useRef(new Held());
  const audio = useRef<ReturnType<typeof engine> | null>(null);
  const muted = useRef(false);
  const ready = useRef(false);
  const [hud, setHud] = useState(() => readHud(initial));
  const [silent, setSilent] = useState(false);
  const [cruise, setCruise] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  function unlock() {
    if (!muted.current && window.AudioContext) {
      audio.current ??= engine();
      audio.current.resume();
    }
  }

  // A clicked button keeps the focus, and Space would press it again instead of firing the nitro.
  function unfocus(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail) event.currentTarget.blur();
  }

  function mute() {
    muted.current = !muted.current;
    setSilent(muted.current);
    unlock();
    audio.current?.update(race.current, muted.current);
  }

  function pause() {
    const game = race.current;
    if (game.mode === "paused") {
      if (game.time === 0) game.mode = "ready";
      else game.start();
    } else if (game.mode === "ready") game.mode = "paused";
    else game.pause();
    held.current.clear();
    setCruise(false);
    audio.current?.update(game, muted.current);
    setHud(readHud(game));
  }

  function restart() {
    held.current.clear();
    setCruise(false);
    race.current = new Race();
    setHud(readHud(race.current));
    setNotice("");
    audio.current?.update(race.current, muted.current);
  }

  function press(source: string, action: Action) {
    if (!ready.current) return;
    unlock();
    if (race.current.mode === "ready") race.current.start();
    if (race.current.mode === "racing") held.current.press(source, action);
  }

  useEffect(() => {
    let closed = false,
      frame = 0;
    let view: ReturnType<typeof import("./view.ts").createView> | undefined;
    let previous = performance.now(),
      lastHud = 0,
      remainder = 0,
      noticeUntil = 0;
    function loop(now: number) {
      const game = race.current;
      remainder += Math.min(0.1, (now - previous) / 1000);
      previous = now;
      const moving = game.mode === "racing";
      const actions = held.current.actions;
      while (remainder >= 1 / 90) {
        game.tick(1 / 90, actions);
        remainder -= 1 / 90;
      }
      view?.draw(game, game.mode === "racing" ? remainder : 0);
      if (moving) {
        audio.current?.update(game, muted.current);
        const event = game.events.at(-1);
        if (event) {
          setNotice(calls[event]);
          noticeUntil = now + 800;
          game.events.length = 0;
        } else if (noticeUntil && now > noticeUntil) {
          setNotice("");
          noticeUntil = 0;
        }
        if (now - lastHud > 45 || game.mode === "finished") {
          setHud(readHud(game));
          lastHud = now;
        }
      }
      frame = requestAnimationFrame(loop);
    }
    import("./view.ts")
      .then(({ createView }) => {
        if (closed) return;
        view = createView(canvas.current!, mirror.current!, targets.current!);
        ready.current = true;
        setLoaded(true);
        frame = requestAnimationFrame(loop);
      })
      .catch((e) => {
        console.error(e);
        setError(true);
      });
    function key(event: KeyboardEvent) {
      const down = event.type === "keydown";
      if (!down) held.current.release(event.code);
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      // Space and Enter press the menu or toolbar button that has the keyboard's focus.
      if (event.code === "Space" || event.code === "Enter") {
        if (event.target instanceof Element && event.target.closest(".tools button, .menu button, .menu a")) return;
      }
      if (down && !event.repeat) {
        if (event.code === "Escape" || event.code === "KeyP") pause();
        if (event.code === "KeyM") mute();
        if (event.code === "KeyR" || (event.code === "Enter" && race.current.mode === "finished")) restart();
      }
      const action = controls[event.code];
      if (!action) return;
      event.preventDefault();
      if (down && !event.repeat) press(event.code, action);
    }
    function blur() {
      if (race.current.mode === "racing") pause();
    }
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", blur);
      closed = true;
      ready.current = false;
      cancelAnimationFrame(frame);
      audio.current?.close();
      audio.current = null;
      view?.dispose();
    };
  }, []);

  function pad(action: Action, label: string) {
    function down(e: PointerEvent<HTMLButtonElement>) {
      if (action === "gas") {
        if (cruise) held.current.release("cruise");
        else press("cruise", "gas");
        setCruise(!cruise);
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      press(`pointer ${e.pointerId}`, action);
    }
    return (
      <button
        aria-label={action}
        onPointerDown={down}
        aria-pressed={action === "gas" ? cruise : undefined}
        onLostPointerCapture={(e) => held.current.release(`pointer ${e.pointerId}`)}
      >
        {action === "gas" && cruise ? "Gas on" : label}
      </button>
    );
  }
  const menu = hud.mode === "finished" || hud.mode === "paused";
  return (
    <main className={`race${hud.boosting ? " boost" : ""}${hud.hit || hud.fallen ? " damage" : ""}`}>
      <canvas ref={canvas} aria-label="Motorcycle race through the canyon" />
      <div className="shade" />
      <div className="targets" ref={targets} aria-hidden>
        {initial.riders.slice(1).map((r) => (
          <i key={r.id} />
        ))}
      </div>
      <div ref={mirror} className="mirror" />
      <div className="meters">
        <div aria-label={`Health ${hud.hp}%`}>
          <svg viewBox="0 0 24 24">
            <path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />
          </svg>
          <i>
            <b style={{ width: hud.hp + "%" }} />
          </i>
        </div>
        <div aria-label={`Nitro ${Math.round(hud.nitro)}%`}>
          <svg viewBox="0 0 24 24">
            <path d="M12 1h8l-6 9h6L7 24l3-10H4z" />
          </svg>
          <i>
            <b style={{ width: hud.nitro + "%" }} />
          </i>
        </div>
      </div>
      <div className="tools" inert={menu}>
        <button
          aria-label={silent ? "Enable sound" : "Mute sound"}
          onClick={(e) => {
            unfocus(e);
            mute();
          }}
        >
          <svg viewBox="0 0 24 24">
            <path d="M2 9h4l6-5v16l-6-5H2z" />
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              d={silent ? "m15 9 7 7m0-7-7 7" : "M15 8q4 4 0 8m3-11q7 7 0 14"}
            />
          </svg>
        </button>
        <button aria-label="Pause and controls" onClick={pause}>
          <svg viewBox="0 0 24 24">
            <path d="M5 4h5v16H5zm9 0h5v16h-5z" />
          </svg>
        </button>
      </div>
      <div className="speed">
        <strong>{hud.speed}</strong> KM/H
        <div>
          <i style={{ width: (hud.speed / 274) * 100 + "%" }} />
        </div>
      </div>
      <div className="place">
        <strong>{hud.position}</strong> / 8
        <div>
          <i className="flag" />
          {(Math.max(0, finish - hud.distance) / 1000).toFixed(2)} KM LEFT
        </div>
      </div>
      {hud.mode === "ready" && (
        <div className="tips">
          <span>
            <kbd>W</kbd> Accelerate
          </span>
          <span>
            <kbd>A</kbd>
            <kbd>D</kbd> Steer
          </span>
          <span>
            <kbd>J</kbd> Punch
          </span>
          <span>
            <kbd>K</kbd> Kick
          </span>
          <span>
            <kbd>Shift</kbd> Nitro
          </span>
        </div>
      )}
      {hud.mode === "racing" && <div className="notice">{hud.fallen ? calls.crash : notice}</div>}
      {!menu && (
        <div className="touch">
          <div>
            {pad("left", "◀")}
            {pad("right", "▶")}
            {pad("brake", "Brake")}
          </div>
          <div>
            {pad("punch", "Punch")}
            {pad("kick", "Kick")}
            {pad("boost", "Nitro")}
            {pad("gas", "Gas")}
          </div>
        </div>
      )}
      {(!loaded || menu) && (
        <div className="menu">
          <h1>
            {error
              ? "WebGL 2 unavailable"
              : !loaded
                ? "Loading canyon…"
                : hud.mode === "paused"
                  ? "Race paused"
                  : hud.position === 1
                    ? "Victory"
                    : "Race finished"}
          </h1>
          {loaded && (
            <>
              <p>
                Position {hud.position} / 8 · {hud.takedowns} takedowns · {hud.time.toFixed(1)}s
              </p>
              {hud.mode === "paused" && (
                <div className="instructions">
                  <p>Get alongside to strike. A red ! means dodge or counter. Near misses and hits refill nitro.</p>
                  <p className="mobile-guide">
                    Tap Gas to toggle acceleration. Hold the other buttons to steer, brake or attack.
                  </p>
                  <p className="desktop-guide">
                    WASD or arrows to ride and brake · J to punch · K to kick · Shift for nitro
                  </p>
                  <p className="desktop-guide">P to pause · M for sound · R to restart</p>
                </div>
              )}
              <div>
                {hud.mode === "paused" && <button onClick={pause}>Resume</button>}
                <button onClick={restart}>Restart</button>
              </div>
            </>
          )}
          {(loaded || error) && <a href="/game">Back to games</a>}
        </div>
      )}
    </main>
  );
}
