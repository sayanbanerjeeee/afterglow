"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useLibrary } from "./provider";
import {
  available,
  emptyScore,
  infer,
  makeCue,
  recommend,
  resolveCue,
  type Cue,
  type Score,
  type Track,
  type Profile,
} from "@/types/score";
import type { Memory } from "@/types/memory";
import { photoMood } from "@/types/soundtrack";
import { lyricCue } from "@/types/lyric-cues";
import { soundtrackEngine, type Selection } from "./score-engine";

export async function scoreRequest<T>(body?: unknown): Promise<T> {
  const r = await fetch(
    "/api/soundtracks",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (!r.headers.get("content-type")?.includes("application/json"))
    throw Error("Sign in again to load soundtracks.");
  const json = await r.json();
  if (!r.ok) throw Error(json.error || "Could not load the soundtrack.");
  return json;
}
const defaults = {
  mode: "Adaptive",
  volume: 0.35,
  muted: false,
  liked: [] as string[],
  paused: false,
  manual: "",
  history: [] as string[],
};
type Prefs = typeof defaults;
type Assignment = { id: string; cue: Cue };
export function samplePhoto(img: HTMLImageElement) {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 40;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, 40, 40);
    const pixels = ctx.getImageData(0, 0, 40, 40).data;
    let warmth = 0;
    for (let i = 0; i < pixels.length; i += 4)
      warmth += (pixels[i] - pixels[i + 2]) / 255;
    return { ...photoMood(pixels, ""), warmth: warmth / 1600 };
  } catch {
    return undefined;
  }
}
function visual(m: Memory) {
  return new Promise<
    { brightness: number; energy: number; warmth: number } | undefined
  >((resolve) => {
    const img = new Image();
    const done = (value?: {
      brightness: number;
      energy: number;
      warmth: number;
    }) => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      resolve(value);
    };
    const timer = setTimeout(() => done(), 15000);
    img.onerror = () => done();
    img.onload = () => done(samplePhoto(img));
    const url = new URL(m.thumbnail || m.image, location.href);
    if (url.origin !== location.origin) return done();
    img.src = url.href;
  });
}
function useController(photo?: Memory, nearby?: string[]) {
  const { user, demo, albums, memories } = useLibrary();
  const path = usePathname();
  const currentAlbum = path.startsWith("/albums/") ? path.split("/")[2] : "";
  const key = "score:v1:" + user.id;
  const [data, set] = useState<Score>(emptyScore);
  const [ready, loaded] = useState(false);
  const [notice, report] = useState("");
  const [prefs, update] = useState(defaults);
  const [playing, mark] = useState("");
  const [enabled, enable] = useState(false);
  const [previewing, preview] = useState(false);
  const [external, externalMode] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [engine] = useState(() => soundtrackEngine(report, mark, setBlocked));
  const [urls] = useState(() => new Map<string, string>());
  const [samples] = useState(
    () => new Map<string, ReturnType<typeof samplePhoto>>(),
  );
  const prefer = useCallback(
    (edit: Partial<Prefs>) => update((p) => ({ ...p, ...edit })),
    [update],
  );
  const refresh = useCallback(async () => {
    try {
      if (!demo) set(await scoreRequest<Score>());
      loaded(true);
    } catch (e) {
      report((e as Error).message);
    }
  }, [demo, set, loaded, report]);
  useEffect(() => {
    const local = urls;
    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        queueMicrotask(() => update({ ...defaults, ...parsed }));
      }
    } catch {}
    queueMicrotask(() => void refresh());
    return () => {
      engine.dispose();
      local.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [engine, key, refresh, urls]);
  useEffect(() => {
    engine.setLevel(prefs.volume, prefs.muted);
    if (ready)
      try {
        localStorage.setItem(key, JSON.stringify(prefs));
      } catch {}
  }, [key, prefs, ready, engine]);
  useEffect(() => {
    const videos = new Set<HTMLVideoElement>();
    function duck(e: Event) {
      const el = e.target;
      if (!(el instanceof HTMLVideoElement)) return;
      if (!el.muted && !el.paused && !el.ended && el.volume > 0) videos.add(el);
      else videos.delete(el);
      engine.duck(videos.size > 0);
    }
    const events = ["playing", "pause", "ended", "volumechange", "emptied"];
    events.forEach((e) => document.addEventListener(e, duck, true));
    const observer = new MutationObserver(() => {
      for (const v of videos) if (!v.isConnected) videos.delete(v);
      engine.duck(videos.size > 0);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      events.forEach((e) => document.removeEventListener(e, duck, true));
    };
  }, [engine]);
  const choices = useMemo(() => data.tracks.filter(available), [data.tracks]);
  function source(track: Track) {
    return (
      urls.get(track.id) ||
      "/api/soundtracks/" +
        encodeURIComponent(track.id) +
        "?v=" +
        encodeURIComponent([track.file?.id, track.file?.modified].join(":"))
    );
  }
  function selection(c: Cue | undefined): Selection | null {
    const t = choices.find((x) => x.id === c?.track);
    if (!t || !c) return null;
    if (
      !t.file ||
      c.start >= t.file.duration ||
      (c.end !== null && c.end > t.file.duration)
    )
      return null;
    return { track: t, cue: c, src: source(t) };
  }
  const save = useCallback(
    async (
      rows: Assignment[],
      album = false,
      initial = false,
      fill = false,
    ) => {
      if (!demo)
        await scoreRequest({ type: "save", rows, album, initial, fill });
      const group = album ? "albums" : "photos";
      set((old) => {
        const next = { ...old[group] };
        for (const r of rows)
          if (
            (!initial || !next[r.id]) &&
            (!fill ||
              (!next[r.id]?.track && next[r.id]?.method === r.cue.method))
          )
            next[r.id] = r.cue;
        return { ...old, [group]: next };
      });
    },
    [demo, set],
  );
  const matching = useCallback(
    (m: Memory, profile?: Profile, avoid?: string, recent = prefs.history) => {
      const sets = albums.filter((a) => a.ids.includes(m.id));
      const preset = sets
        .map((a) => data.albums[a.id])
        .find((c) => c && c.method !== "none");
      const mood = profile || preset?.profile || infer(m, sets);
      const linked =
        !profile && preset?.track && choices.find((t) => t.id === preset.track);
      return linked
        ? makeCue(mood, linked)
        : lyricCue(m.id, mood, choices, recent, prefs.liked, avoid);
    },
    [albums, choices, data.albums, prefs.history, prefs.liked],
  );
  const tried = useRef(new Set<string>());
  const queue = useMemo(
    () => memories.filter((m) => !m.video && !m.isVideo),
    [memories],
  );
  const signature = choices.map((t) => t.id).join(",");
  const refine = path === "/settings/soundtracks";
  const [retry, bump] = useState(0);
  useEffect(() => {
    if (!ready) return;
    const wantsSample = (c?: Cue) =>
      refine &&
      c?.method === "auto" &&
      !c.profile.visual &&
      c.profile.confidence < 0.4;
    const pending = queue.filter((m) => {
      const c = data.photos[m.id];
      return (
        !c ||
        (!c.track &&
          (c.method === "auto" || c.method === "mood") &&
          (choices.length || wantsSample(c)) &&
          !tried.current.has(m.id + signature + refine))
      );
    });
    if (!pending.length) return;
    let cancel = false;
    const timer = setTimeout(async () => {
      const rows: Assignment[] = [];
      const fresh = !data.photos[pending[0].id];
      const recent = [...prefs.history];
      const group = pending
        .filter((m) => !data.photos[m.id] === fresh)
        .slice(0, refine ? 4 : 75);
      if (refine)
        await Promise.all(
          group.map(async (m) => {
            if (
              wantsSample(data.photos[m.id]) &&
              !samples.has(m.checksum || m.id)
            )
              samples.set(m.checksum || m.id, await visual(m));
          }),
        );
      if (cancel) return;
      for (const m of group) {
        const prior = data.photos[m.id];
        const sets = albums.filter((a) => a.ids.includes(m.id));
        const profile =
          (wantsSample(prior) && samples.get(m.checksum || m.id)
            ? undefined
            : prior?.profile) ??
          sets
            .map((a) => data.albums[a.id])
            .find((c) => c && c.method !== "none")?.profile ??
          infer(
            m,
            sets,
            samples.get(m.checksum || m.id) ??
              (pending.length <= 3 ? await visual(m) : undefined),
          );
        if (cancel) return;
        const preset = sets
          .map((a) => data.albums[a.id])
          .find((c) => c?.track && choices.some((t) => t.id === c.track));
        const cue =
          preset && prior?.method !== "mood"
            ? { ...preset, method: "auto" as const, continuous: false, profile }
            : matching(m, profile, undefined, recent);
        if (prior?.method === "mood") cue.method = "mood";
        if (cue.track) {
          recent.unshift(cue.track);
          recent.splice(4);
        }
        if (fresh || cue.track || (profile.visual && !prior?.profile.visual))
          rows.push({ id: m.id, cue });
        tried.current.add(m.id + signature + refine);
      }
      if (!rows.length) {
        if (pending.length > group.length) bump((n) => n + 1);
        return;
      }
      try {
        await save(rows, false, fresh, !fresh);
      } catch (e) {
        report((e as Error).message);
      }
    }, 350);
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [
    ready,
    data.photos,
    data.albums,
    queue,
    signature,
    refine,
    matching,
    choices,
    albums,
    save,
    prefs,
    retry,
    samples,
  ]);
  const photoCue = photo ? data.photos[photo.id] : undefined;
  const setting = data.albums[currentAlbum];
  const albumCue =
    setting?.method === "album" && !setting.track
      ? {
          ...setting,
          track:
            recommend(currentAlbum, setting.profile, choices, [], prefs.liked)
              ?.id ?? null,
        }
      : setting;
  const effective = resolveCue(photoCue, albumCue);
  const target = selection(effective || undefined);
  const opening =
    choices.find((t) => t.id === "ennasona") ??
    choices.find((t) => t.primary === "Romantic") ??
    choices[0];
  const silent =
    photoCue?.method === "off" ||
    (prefs.mode === "Adaptive" && photoCue?.method === "none");
  const begin = useEffectEvent(() => play());
  const entrance = path === "/" || path === "/museum";
  useEffect(() => {
    if (
      !ready ||
      !entrance ||
      !opening ||
      enabled ||
      external ||
      previewing ||
      prefs.paused ||
      prefs.muted ||
      !prefs.volume ||
      silent
    )
      return;
    begin();
  }, [
    ready,
    entrance,
    opening,
    enabled,
    external,
    previewing,
    prefs.paused,
    prefs.muted,
    prefs.volume,
    silent,
  ]);
  useEffect(() => {
    if (!enabled || prefs.paused || external || !blocked) return;
    const resume = (event: Event) => {
      if (
        event.type !== "click" &&
        event.target instanceof Element &&
        event.target.closest("button, a, input, select")
      )
        return;
      engine.resume();
    };
    document.addEventListener("click", resume, true);
    document.addEventListener("keydown", resume, true);
    document.addEventListener("touchend", resume, true);
    return () => {
      document.removeEventListener("click", resume, true);
      document.removeEventListener("keydown", resume, true);
      document.removeEventListener("touchend", resume, true);
    };
  }, [enabled, prefs.paused, external, blocked, engine]);
  const active = target?.track.id;
  const start = target?.cue.start,
    end = target?.cue.end,
    src = target?.src;
  const focused = photo?.id;
  const showingFilm = path === "/" && !focused;
  const last = useRef("");
  const switchCue = useEffectEvent(() => {
    if (!enabled || prefs.paused || external || previewing) return;
    if (photoCue?.method === "off") engine.select(null);
    else if (prefs.mode !== "Adaptive") return;
    else if (photoCue?.method === "none") engine.select(null);
    else if (target) engine.select(target);
    else if ((showingFilm || !playing) && opening)
      engine.select(selection(makeCue(inferFallback, opening)));
  });
  useEffect(() => {
    switchCue();
  }, [
    showingFilm,
    focused,
    currentAlbum,
    active,
    start,
    end,
    src,
    photoCue?.method,
    playing,
    opening,
    engine,
    enabled,
    external,
    previewing,
    prefs.mode,
    prefs.paused,
  ]);
  const prepare = useEffectEvent((limit: number) => {
    const neighbours = (nearby ?? []).flatMap((id) => {
      if (!id || id === focused) return [];
      const cue = resolveCue(data.photos[id], albumCue);
      const track = selection(cue ?? undefined);
      return track ? [track] : [];
    });
    engine.preload(neighbours, limit);
  });
  useEffect(() => {
    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    if (
      !enabled ||
      prefs.paused ||
      prefs.muted ||
      blocked ||
      external ||
      previewing ||
      prefs.mode !== "Adaptive" ||
      connection?.saveData ||
      connection?.effectiveType?.endsWith("2g")
    ) {
      engine.preload([]);
      return;
    }
    // Give the selected photo priority and skip speculative work during rapid swipes.
    const timer = setTimeout(
      () => prepare(connection?.effectiveType === "3g" ? 1 : 2),
      100,
    );
    const ahead = setTimeout(() => {
      if (connection?.effectiveType !== "3g" && !document.hidden) prepare(4);
    }, 850);
    return () => {
      clearTimeout(timer);
      clearTimeout(ahead);
    };
  }, [
    enabled,
    prefs.paused,
    prefs.muted,
    blocked,
    external,
    previewing,
    prefs.mode,
    engine,
    nearby,
    focused,
    data.photos,
    albumCue?.track,
    choices,
  ]);
  useEffect(() => {
    if (playing && playing !== last.current) {
      last.current = playing;
      update((p) => ({
        ...p,
        history: [playing, ...p.history.filter((x) => x !== playing)].slice(
          0,
          4,
        ),
      }));
    }
  }, [playing]);
  const beforePreview = useRef<
    { enabled: boolean; paused: boolean } | undefined
  >(undefined);
  function play(c?: Cue, isPreview = false) {
    if (isPreview && !previewing)
      beforePreview.current = { enabled, paused: prefs.paused };
    if (!isPreview) beforePreview.current = undefined;
    externalMode(false);
    preview(isPreview);
    prefer({ paused: false });
    enable(true);
    engine.resume();
    if (!c && prefs.mode === "Continuous" && playing) return;
    const picked = c
      ? selection(c)
      : prefs.mode === "Manual"
        ? selection(
            makeCue(
              inferFallback,
              choices.find((t) => t.id === prefs.manual),
            ),
          )
        : target;
    if (!c && silent) engine.select(null);
    else if (picked) engine.select(picked, isPreview);
    else if (!playing && opening)
      engine.select(selection(makeCue(inferFallback, opening)));
  }
  function pause() {
    prefer({ paused: true });
    engine.pause();
    preview(false);
  }
  function outside(on: boolean) {
    if (on) {
      engine.stop();
      enable(false);
      preview(false);
    }
    externalMode(on);
  }
  function updateTrack(t: Track) {
    set((old) => ({
      ...old,
      tracks: old.tracks.some((x) => x.id === t.id)
        ? old.tracks.map((x) => (x.id === t.id ? t : x))
        : [...old.tracks, t],
    }));
    if (playing === t.id && !available(t)) engine.select(null);
  }
  return {
    demo,
    samples,
    ready,
    data,
    choices,
    refresh,
    save,
    matching,
    play,
    pause,
    playing,
    blocked,
    enabled,
    external,
    outside,
    prefs,
    prefer,
    notice,
    report,
    previewing,
    endPreview() {
      preview(false);
      engine.select(null);
      const prior = beforePreview.current;
      beforePreview.current = undefined;
      if (prior) {
        enable(prior.enabled);
        prefer({ paused: prior.paused });
        if (prior.paused || !prior.enabled) engine.pause();
      }
    },
    retry() {
      tried.current.clear();
      bump((n) => n + 1);
      report("");
      void refresh();
    },
    updateTrack,
    replaceTracks(tracks: Track[]) {
      set((old) => ({ ...old, tracks }));
    },
    demoFile(t: Track, file: File) {
      const prev = urls.get(t.id);
      if (prev) URL.revokeObjectURL(prev);
      urls.set(t.id, URL.createObjectURL(file));
      updateTrack(t);
    },
  };
}
export const inferFallback: Profile = {
  primary: "Romantic",
  secondary: [],
  intensity: 0.5,
  confidence: 1,
};
const ScoreContext = createContext<ReturnType<typeof useController> | null>(
  null,
);
export function useScore() {
  return useContext(ScoreContext)!;
}
export function ScoreProvider({
  photo,
  nearby,
  children,
}: {
  photo?: Memory;
  nearby?: string[];
  children: ReactNode;
}) {
  const control = useController(photo, nearby);
  return (
    <ScoreContext.Provider value={control}>{children}</ScoreContext.Provider>
  );
}
