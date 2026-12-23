import type { Cue, Track } from "@/types/score";

export type Selection = { track: Track; cue: Cue; src: string };
type Voice = {
  started: boolean;
  audio: HTMLAudioElement;
  gain?: GainNode;
  factor: number;
  fade?: ReturnType<typeof setInterval>;
  recovery?: ReturnType<typeof setTimeout>;
  choice: Selection;
  timer?: ReturnType<typeof setTimeout>;
  retry: boolean;
};
export function soundtrackEngine(
  report: (message: string) => void,
  change: (id: string) => void,
  blocked: (value: boolean) => void,
) {
  let ctx: AudioContext | undefined,
    master: GainNode | undefined,
    live: Voice | undefined;
  let level = 0.34,
    muted = false,
    paused = true,
    duck = false;
  const voices = new Set<Voice>();
  // Detached media elements retain their native seek buffers in this tab.
  // Keep the gain with the element: Web Audio permits only one source per element.
  type BufferEntry = Pick<Voice, "audio" | "gain"> & {
    size: number;
    played: boolean;
  };
  const prepared = new Map<string, BufferEntry>();
  const budget = 64 * 1024 * 1024;
  const key = (c: Selection) => JSON.stringify([c.src, c.cue.start]);
  function release(audio: HTMLAudioElement) {
    audio.oncanplay = null;
    audio.removeAttribute("src");
    audio.load();
  }
  function evict(id: string) {
    const entry = prepared.get(id);
    if (!entry) return;
    prepared.delete(id);
    release(entry.audio);
  }
  function clearPreload(keep?: Set<string>) {
    for (const [id, entry] of prepared) {
      if (keep && (keep.has(id) || entry.played)) continue;
      evict(id);
    }
  }
  function store(
    c: Selection,
    audio: HTMLAudioElement,
    played: boolean,
    gain?: GainNode,
  ) {
    const size = c.track.file?.size ?? budget;
    if (size > budget || audio.error) {
      release(audio);
      return;
    }
    evict(key(c));
    let bytes = Array.from(prepared.values()).reduce(
      (total, x) => total + x.size,
      size,
    );
    for (const [id, entry] of prepared) {
      if (prepared.size < 7 && bytes <= budget) break;
      bytes -= entry.size;
      evict(id);
    }
    prepared.set(key(c), { audio, gain, size, played });
  }
  function volume() {
    for (const v of voices)
      if (!v.gain) {
        v.audio.muted = muted;
        v.audio.volume = Math.min(1, level * v.factor * (duck ? 0.12 : 1));
      }
    if (master && ctx)
      master.gain.setTargetAtTime(
        muted ? 0 : level * (duck ? 0.12 : 1),
        ctx.currentTime,
        0.08,
      );
  }
  function unlock() {
    if (typeof AudioContext === "undefined") return;
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -19;
      limiter.ratio.value = 4;
      master.connect(limiter).connect(ctx.destination);
      volume();
    }
    if (ctx.state !== "running") {
      blocked(true);
      const context = ctx;
      void context
        .resume()
        .then(() => {
          if (ctx === context && live && !live.audio.paused) blocked(false);
        })
        .catch(() => blocked(true));
    }
  }
  function drop(v: Voice, remember = false) {
    clearTimeout(v.timer);
    clearTimeout(v.recovery);
    clearInterval(v.fade);
    voices.delete(v);
    v.audio.onended =
      v.audio.onerror =
      v.audio.ontimeupdate =
      v.audio.onplaying =
        null;
    v.audio.pause();
    v.gain?.disconnect();
    if (remember && v.started && !paused && !v.audio.error) {
      v.audio.preload = "metadata";
      v.audio.currentTime = v.choice.cue.start;
      store(v.choice, v.audio, true, v.gain);
    } else release(v.audio);
  }
  function ramp(v: Voice, to: number, seconds: number) {
    if (!v.gain) {
      clearInterval(v.fade);
      const start = performance.now(),
        from = v.factor;
      v.fade = setInterval(() => {
        const elapsed = Math.min(
          1,
          (performance.now() - start) / (seconds * 1000),
        );
        v.factor = from + (to - from) * elapsed;
        volume();
        if (elapsed === 1) clearInterval(v.fade);
      }, 40);
      return;
    }
    const now = ctx!.currentTime,
      g = v.gain.gain;
    const held = g.value;
    g.cancelScheduledValues(now);
    g.setValueAtTime(held, now);
    g.linearRampToValueAtTime(to, now + seconds);
  }
  function retire(v: Voice) {
    if (v.timer) return;
    ramp(v, 0, 0.32);
    v.timer = setTimeout(() => drop(v, true), 380);
  }
  function play(v: Voice) {
    v.audio.play().catch((e) => {
      if (live !== v || paused || e.name === "AbortError") return;
      if (e.name === "NotAllowedError") {
        blocked(true);
        return;
      }
      report(
        "Playback unavailable. Check your connection or sign in again, then press play.",
      );
    });
  }
  function select(choice: Selection | null, force = false) {
    if (!choice) {
      for (const voice of voices) retire(voice);
      live = undefined;
      change("");
      return;
    }
    if (paused) return;
    if (
      !force &&
      live?.choice.src === choice.src &&
      live.choice.cue.start === choice.cue.start &&
      live.choice.cue.end === choice.cue.end
    ) {
      live.choice = choice;
      return;
    }
    // A second swipe may supersede an unready request. Keep the last
    // audible voice playing until the newest selection is actually ready.
    for (const old of voices)
      if (!old.started || old.timer) drop(old, !!old.timer);
    live = voices.values().next().value;
    if (
      !force &&
      live &&
      key(live.choice) === key(choice) &&
      live.choice.cue.end === choice.cue.end
    )
      return;
    const previous = live;
    if (prepared.get(key(choice))?.audio.error) evict(key(choice));
    const cached = prepared.get(key(choice));
    prepared.delete(key(choice));
    const audio = cached?.audio ?? new Audio();
    audio.oncanplay = null;
    const gain = cached?.gain ?? ctx?.createGain();
    if (ctx && gain && master) {
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setValueAtTime(0, ctx.currentTime);
      if (!cached?.gain) ctx.createMediaElementSource(audio).connect(gain);
      gain.connect(master);
    }
    const v: Voice = {
      audio,
      gain,
      choice,
      retry: false,
      factor: 0,
      started: false,
    };
    voices.add(v);
    if (!gain) volume();
    live = v;
    const begin = () => v.choice.cue.start;
    audio.preload = "auto";
    if (audio.getAttribute("src") !== choice.src) audio.src = choice.src;
    if (!cached) audio.currentTime = begin();
    audio.onplaying = () => {
      if (v !== live || paused) return;
      v.started = true;
      blocked(!!ctx && ctx.state !== "running");
      if (previous && voices.has(previous)) retire(previous);
      ramp(v, choice.track.gain, previous || begin() > 0 ? 0.28 : 1.8);
      change(choice.track.id);
      report("");
    };
    audio.ontimeupdate = () => {
      if (v !== live || paused) return;
      const end = v.choice.cue.end;
      if (end !== null && audio.currentTime >= end) audio.currentTime = begin();
    };
    audio.onended = () => {
      if (live === v && !paused) {
        audio.currentTime = begin();
        play(v);
      }
    };
    audio.onerror = () => {
      if (v !== live || paused) return;
      if (!v.retry) {
        v.retry = true;
        v.recovery = setTimeout(() => {
          if (live === v && !paused) {
            audio.load();
            audio.currentTime = begin();
            play(v);
          }
        }, 1200);
      } else {
        drop(v);
        live =
          previous && voices.has(previous) && !previous.timer
            ? previous
            : undefined;
        change(live?.choice.track.id || "");
        report(
          "Recording unavailable. Refresh Soundtracks or reconnect Drive.",
        );
      }
    };
    play(v);
  }
  function pause() {
    paused = true;
    blocked(false);
    for (const v of voices) {
      if (v !== live) drop(v);
      else v.audio.pause();
    }
  }
  return {
    select,
    pause,
    resume() {
      unlock();
      paused = false;
      if (live && live.audio.paused) play(live);
    },
    setLevel(n: number, m: boolean) {
      level = n;
      muted = m;
      volume();
    },
    duck(value: boolean) {
      duck = value;
      volume();
    },
    preload(choices: Selection[], limit = 4) {
      const wanted = paused
        ? []
        : choices
            .filter(
              (c) => !Array.from(voices).some((v) => key(v.choice) === key(c)),
            )
            .slice(0, 4);
      clearPreload(new Set(wanted.map(key)));
      for (const c of wanted.slice(0, limit)) {
        if (
          prepared.has(key(c)) ||
          (c.track.file?.size ?? Infinity) > budget / 2
        )
          continue;
        const audio = new Audio();
        store(c, audio, false);
        audio.preload = "auto";
        audio.src = c.src;
        audio.currentTime = c.cue.start;
        audio.oncanplay = () => {
          audio.preload = "metadata";
        };
      }
    },
    stop() {
      pause();
      for (const v of voices) drop(v);
      live = undefined;
      change("");
      clearPreload();
    },
    dispose() {
      for (const v of voices) drop(v);
      live = undefined;
      clearPreload();
      void ctx?.close();
      ctx = undefined;
      master = undefined;
    },
  };
}
