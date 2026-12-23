import { test } from "node:test";
import { lyricCue } from "../src/types/lyric-cues";
import timings from "../src/types/lyric-times.json";
import assert from "node:assert/strict";
import {
  musicLink,
  photoMood,
  passages,
  closest,
} from "../src/types/soundtrack";

test("music embeds accept canonical providers and strip sharing parameters", () => {
  const path = "/playlist/37i9dQZF1DX4sWSpwq3LiO";
  assert.equal(
    musicLink("https://open.spotify.com" + path + "?si=123")?.embed,
    "https://open.spotify.com/embed" + path,
  );
  assert.equal(
    musicLink("https://music.apple.com/in/album/name/123?i=456&x=1")?.embed,
    "https://embed.music.apple.com/in/album/name/123?i=456",
  );
  assert.equal(
    musicLink("https://open.spotify.com.evil.test" + path),
    undefined,
  );
  assert.equal(musicLink("javascript:alert(1)"), undefined);
});
test("quiet and bright images select different passages, ignoring silence", () => {
  const file = new File([], "sample.wav");
  const rate = 12000;
  const samples = new Float32Array(rate * 32);
  assert.deepEqual(passages(samples, rate, file), []);
  for (let i = 0; i < samples.length; i++) {
    const loud = i >= rate * 16;
    samples[i] =
      (loud ? 0.48 : 0.025) *
      Math.sin((i * 2 * Math.PI * (loud ? 2100 : 170)) / rate);
  }
  const options = passages(samples, rate, file);
  const dark = photoMood(new Uint8ClampedArray([30, 30, 30, 255]), "quiet");
  const bright = photoMood(
    new Uint8ClampedArray([255, 255, 255, 255, 255, 130, 80, 255]),
    "party",
  );
  assert.equal(closest(dark, options).start, 0);
  assert.equal(closest(bright, options).start, 16);
});

import {
  registry,
  matchFile,
  infer,
  recommend,
  checkCue,
  available,
  makeCue,
} from "../src/types/score";
import type { Memory } from "../src/types/memory";
const connected = registry.map((track, i) => ({
  ...track,
  file: {
    id: String(i),
    name: track.title + ".mp3",
    mime: "audio/mpeg",
    size: 123,
    duration: 120,
  },
}));
test("lyric cues respect mood, version duration and explicit timings", () => {
  const t = connected.find((t) => t.id === "ennasona")!;
  const song = { ...t, file: { ...t.file, duration: 213.7 } };
  const p = {
    primary: "Intimate" as const,
    secondary: [],
    intensity: 0.6,
    confidence: 1,
  };
  assert.equal(lyricCue("photo", p, [song]).start, 87);
  assert.equal(lyricCue("photo", p, [t]).start, 0);
  assert.equal(lyricCue("photo", p, [{ ...song, start: 15 }]).start, 15);
  for (const [id, entry] of Object.entries(timings)) {
    assert.ok(registry.some((t) => t.id === id));
    for (const seconds of Object.values(entry.lines).flat())
      assert.ok(seconds > 1 && seconds < entry.duration - 20);
  }
});
test("all 37 titles have unique stable ids and normalise to one file each", () => {
  assert.equal(registry.length, 37);
  assert.equal(new Set(registry.map((t) => t.id)).size, 37);
  registry.forEach((t, i) =>
    assert.equal(
      matchFile(
        i + 1 + " - " + t.title.toUpperCase().replaceAll(" ", "_") + ".m4a",
        registry,
      )?.id,
      t.id,
    ),
  );
  assert.equal(
    matchFile("Pal.mp3", [...registry, { ...registry[0], id: "other" }]),
    undefined,
  );
  assert.equal(matchFile("not-in-list.mp3", registry), undefined);
  assert.equal(
    matchFile("store.example - Janiye (From _Film_) - Singer.mp3", registry)
      ?.title,
    "Janiye",
  );
  assert.equal(
    matchFile("Tere Do Naina (feat. Singer) - Artist.mp3", registry)?.title,
    "Tere Do Naina",
  );
  assert.equal(
    matchFile("Pal - Artist-256K.mp3", registry)?.title,
    "Pal (Jalebi)",
  );
  assert.equal(matchFile("Pal remix - Artist.mp3", registry), undefined);
  assert.equal(matchFile("Pal.mp3", registry)?.title, "Pal (Jalebi)");
  assert.equal(matchFile("Tujhko.mp3", registry)?.title, "Tujhko (Cocktail 2)");
});
test("context and tags inform suggestions and deterministic ranking respects availability and history", () => {
  const m = {
    id: "a",
    tags: ["playful"],
    caption: "first date",
    title: "IMG",
    location: "",
    story: "",
  } as Memory;
  const p = infer(m, [
    { id: "album", title: "Sunset", ids: ["a"], description: "" },
  ]);
  assert.equal(p.primary, "Playful");
  assert.ok(
    p.secondary.includes("Butterflies") && p.secondary.includes("Peaceful"),
  );
  assert.equal(recommend(m.id, p, registry), undefined);
  const t = recommend(m.id, p, connected)!;
  assert.equal(t.id, recommend(m.id, p, connected)?.id);
  assert.notEqual(t.id, recommend(m.id, p, connected, [t.id])?.id);
  assert.notEqual(t.id, recommend(m.id, p, connected, [], [], t.id)?.id);
  assert.ok(!available({ ...t, disabled: true }));
  assert.ok(!available({ ...t, file: { ...t.file!, missing: true } }));
  assert.equal(makeCue(p, t).start, 0);
  assert.equal(
    infer({ ...m, tags: [], caption: "", time: "22:00" }, []).primary,
    "Peaceful",
  );
});
test("only bounded playable time windows are accepted", () => {
  for (const [start, end] of [
    [-1, 1],
    [30, 30],
    [30, 27],
    [30, 62],
    [60, null],
    [NaN, 3],
  ] as const)
    assert.equal(checkCue(start, end, 60), false);
  assert.ok(checkCue(0, null, 60) && checkCue(42, 59, 60));
});

import { resolveCue } from "../src/types/score";
test("manual and disabled cues outrank album playback", () => {
  const profile = infer(
    {
      title: "Sunset",
      tags: [],
      location: "",
      caption: "",
      story: "",
    } as unknown as Memory,
    [],
  );
  const auto = makeCue(profile, connected[0]);
  const album = {
    ...makeCue(profile, connected[1]),
    method: "album" as const,
    continuous: true,
  };
  const manual = { ...auto, method: "manual" as const, start: 42 };
  assert.equal(resolveCue(auto, album), album);
  assert.equal(resolveCue(manual, album), manual);
  assert.equal(resolveCue({ ...auto, method: "off" }, album), null);
  assert.equal(resolveCue({ ...auto, method: "none" }, album), null);
  assert.equal(resolveCue(auto), auto);
});

import {
  soundtrackEngine,
  type Selection,
} from "../src/components/score-engine";

test("adjacent cues reuse prepared audio and rapid swipes preserve the audible song", (t) => {
  const created: FakeAudio[] = [];
  class FakeAudio {
    src = "";
    currentTime = 0;
    paused = true;
    onplaying?: () => void;
    constructor() {
      created.push(this);
    }
    getAttribute() {
      return this.src;
    }
    removeAttribute() {
      this.src = "";
    }
    load() {}
    pause() {
      this.paused = true;
    }
    async play() {
      this.paused = false;
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, "Audio");
  Object.defineProperty(globalThis, "Audio", {
    configurable: true,
    value: FakeAudio,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "Audio", original);
    else Reflect.deleteProperty(globalThis, "Audio");
  });
  const engine = soundtrackEngine(
    () => {},
    () => {},
    () => {},
  );
  t.after(() => engine.dispose());
  const track = connected[0];
  const select = (start: number): Selection => ({
    track,
    src: "song",
    cue: {
      ...makeCue(
        { primary: "Happy", secondary: [], confidence: 1, intensity: 1 },
        track,
      ),
      start,
    },
  });
  engine.resume();
  engine.select(select(5));
  created[0].onplaying?.();
  engine.preload([select(20), select(45)]);
  assert.deepEqual(
    created.map((a) => a.currentTime),
    [5, 20, 45],
  );
  engine.select(select(20));
  assert.equal(created[1].paused, false);
  engine.select(select(45));
  assert.equal(created.length, 3);
  assert.equal(created[1].src, "");
  assert.equal(created[0].paused, false);
  assert.equal(created[2].paused, false);
  engine.select(select(5));
  assert.equal(created[2].src, "");
  assert.equal(created.length, 3);
  engine.preload([select(80)]);
  engine.stop();
  assert.ok(created.every((a) => a.src === ""));
  // A → B → A during a crossfade should reuse A at its lyric start.
  created.length = 0;
  engine.resume();
  engine.select(select(10));
  created[0].onplaying?.();
  created[0].currentTime = 16;
  engine.select(select(30));
  created[1].onplaying?.();
  engine.select(select(10));
  assert.equal(created.length, 2);
  assert.equal(created[0].currentTime, 10);
  assert.equal(created[0].paused, false);
  created[0].onplaying?.();
  const neighbours = [40, 50, 60, 70].map(select);
  engine.preload(neighbours, 2);
  assert.equal(created.length, 4);
  engine.preload(neighbours);
  assert.equal(created.length, 6);
  engine.preload(neighbours.slice(1), 2);
  assert.equal(created[5].src, "song");
  engine.select({ ...select(10), src: "song?v=2" });
  assert.equal(created.length, 7);
  engine.dispose();
  assert.ok(created.every((a) => a.src === ""));
});
