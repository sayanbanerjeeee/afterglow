"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Music2, X, Square } from "lucide-react";
import {
  musicLink,
  photoMood,
  passages,
  closest,
  type Passage,
} from "@/types/soundtrack";
import type { Memory } from "@/types/memory";
import { useLibrary } from "./provider";
import { ScoreProvider, useScore } from "./score-provider";
import { ScoreControls } from "./score-controls";

type Focus = { memory?: Memory; nearby: string[] };
const SelectPhoto = createContext<(focus?: Focus) => void>(() => {});
export function usePhotoMusic(memory?: Memory, items?: Memory[], index = -1) {
  const select = useContext(SelectPhoto);
  useEffect(() => {
    const nearby: string[] = [];
    if (items?.length) {
      const collect = (direction: number, count: number) => {
        const origin = !memory && direction < 0 ? items.length : index;
        for (let step = 1; step <= items.length && count; step++) {
          const item =
            items[(origin + step * direction + items.length) % items.length];
          if (
            item.id === memory?.id ||
            item.video ||
            item.isVideo ||
            nearby.includes(item.id)
          )
            continue;
          nearby.push(item.id);
          count--;
        }
      };
      collect(1, 1);
      collect(-1, 1);
      collect(1, 2);
    }
    select({ memory, nearby });
    return () => select(undefined);
  }, [memory, items, index, select]);
}
export function MusicProvider({ children }: { children: ReactNode }) {
  const [focus, select] = useState<Focus>();
  return (
    <SelectPhoto.Provider value={select}>
      <Current.Provider value={focus?.memory}>
        <ScoreProvider photo={focus?.memory} nearby={focus?.nearby}>
          {children}
        </ScoreProvider>
      </Current.Provider>
    </SelectPhoto.Provider>
  );
}
const Current = createContext<Memory | undefined>(undefined);
const defaultMusic = "https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO";

function LocalPlayer({ files }: { files: File[] }) {
  const memory = useContext(Current);
  const player = useRef<HTMLAudioElement>(null);
  const [choices, setChoices] = useState<Passage[]>([]);
  const [selected, choose] = useState<Passage>();
  const [message, setMessage] = useState(
    "Listening for changes in volume and tone…",
  );
  useEffect(() => {
    let cancelled = false;
    async function scan() {
      const found: Passage[] = [];
      let skipped = 0;
      for (const file of files) {
        if (cancelled) return;
        try {
          if (file.size > 64 * 1024 * 1024) throw Error();
          const context = new OfflineAudioContext(1, 1, 12000);
          const buffer = await context.decodeAudioData(
            await file.arrayBuffer(),
          );
          const windows = passages(
            buffer.getChannelData(0),
            buffer.sampleRate,
            file,
          );
          if (!windows.length) skipped++;
          found.push(...windows);
        } catch {
          skipped++;
        }
      }
      if (cancelled) return;
      setChoices(found);
      setMessage(
        found.length
          ? skipped
            ? skipped + " unsupported or silent files skipped."
            : ""
          : "Choose playable, unprotected audio up to 64 MB per file.",
      );
      choose(found[0]);
    }
    void scan();
    return () => {
      cancelled = true;
    };
  }, [files]);
  useEffect(() => {
    if (!memory || memory.isVideo || !choices.length) return;
    const img = new Image();
    const timer = setTimeout(() => {
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 48;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        try {
          ctx.drawImage(img, 0, 0, 48, 48);
          const mood = photoMood(
            ctx.getImageData(0, 0, 48, 48).data,
            [memory.title, memory.caption, ...memory.tags].join(" "),
          );
          choose(closest(mood, choices));
        } catch {
          /* Keep the current song when the preview cannot be sampled. */
        }
      };
      img.src = memory.thumbnail || memory.image;
    }, 0);
    return () => {
      clearTimeout(timer);
      img.onload = null;
    };
  }, [memory, choices]);
  const active = useRef(false);
  useEffect(() => {
    const audio = player.current;
    if (!audio || !selected) return;
    const url = URL.createObjectURL(selected.file);
    audio.src = url;
    audio.currentTime = selected.start;
    if (active.current)
      audio.play().catch(() => {
        active.current = false;
      });
    return () => URL.revokeObjectURL(url);
  }, [selected]);
  return (
    <>
      <p role="status">{message}</p>
      {selected && (
        <>
          <p className="my-2">
            {selected.file.name} · {Math.floor(selected.start / 60)}:
            {String(selected.start % 60).padStart(2, "0")}
          </p>
          <audio
            ref={player}
            className="w-full"
            controls
            onPlay={() => (active.current = true)}
            onPause={(e) => {
              if (
                e.currentTarget.paused &&
                !e.currentTarget.ended &&
                e.currentTarget.readyState > 0
              )
                active.current = false;
            }}
            onEnded={() => {
              const list = choices.filter((p) => p.start === 0);
              const next =
                list[
                  (list.findIndex((p) => p.file === selected.file) + 1) %
                    list.length
                ] || choices[0];
              if (next === selected)
                player.current?.play().catch(() => {
                  active.current = false;
                });
              else choose(next);
            }}
          />
          <p className="mt-2">
            Press play, then focus a museum photo or open a memory. The song
            continues from the matching passage.
          </p>
        </>
      )}
    </>
  );
}

export default function Music() {
  const score = useScore();
  const { user } = useLibrary();
  const key = "afterglow:playlist:" + user.id;
  const [open, show] = useState(false);
  const [link, setLink] = useState("");
  const [source, setSource] = useState<ReturnType<typeof musicLink>>();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [batch, setBatch] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const running = !!source || !!files.length;
  function close() {
    show(false);
    trigger.current?.focus();
  }
  function stop() {
    score.outside(false);
    setSource(undefined);
    setFiles([]);
    setError("");
  }
  function connect(raw: string) {
    const next = musicLink(raw);
    if (!next) {
      setError("Paste a full open.spotify.com or music.apple.com link.");
      return;
    }
    stop();
    score.outside(true);
    setSource(next);
    setLink(next.url);
    try {
      localStorage.setItem(key, next.url);
    } catch {}
  }
  return (
    <>
      <button
        ref={trigger}
        aria-label="Music"
        aria-expanded={open}
        aria-controls="music-panel"
        onClick={() => {
          if (open) return close();
          if (!running) {
            let saved = "";
            try {
              saved = localStorage.getItem(key) || "";
            } catch {}
            setLink(saved || defaultMusic);
          }
          show(true);
        }}
      >
        <Music2 />
      </button>
      <section
        id="music-panel"
        aria-label="Music player"
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
      >
        <div className="flex items-center justify-between">
          <span className="label">Our soundtrack</span>
          <button aria-label="Minimise music player" onClick={close}>
            <X />
          </button>
        </div>
        <ScoreControls close={close} />
        {score.external && source && (
          <>
            <iframe
              title={source.name + " player"}
              src={source.embed}
              width="100%"
              height={source.name === "Spotify" ? 152 : 235}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              referrerPolicy="no-referrer"
            />
            <a
              className="underline"
              target="_blank"
              rel="noreferrer"
              href={source.url}
            >
              Open in {source.name}
            </a>
          </>
        )}
        {score.external && files.length > 0 && (
          <LocalPlayer key={batch} files={files} />
        )}
        {score.external && running && (
          <button className="flex items-center gap-2" onClick={stop}>
            <Square size={14} />
            Stop and unload
          </button>
        )}
        <label className="label mt-3 block" htmlFor="music-link">
          Spotify or Apple Music link
        </label>
        <form
          className="flex items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            connect(link);
          }}
        >
          <input
            id="music-link"
            placeholder="Spotify or Apple Music link"
            value={link}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setLink(e.target.value)}
          />
          <button className="underline">Load</button>
        </form>
        {error && <p role="alert">{error}</p>}
        <details className="mt-4">
          <summary className="cursor-pointer">Match my audio to photos</summary>
          <p className="mt-2">
            Choose audio you have permission to use. Matching runs on this
            device for this session. Streaming playlists play independently.
          </p>
          <input
            type="file"
            aria-label="Choose music files"
            multiple
            accept="audio/*"
            onChange={(e) => {
              const selected = Array.from(e.target.files || []);
              if (selected.length) {
                stop();
                score.outside(true);
                setFiles(selected);
                setBatch((n) => n + 1);
              }
              e.target.value = "";
            }}
          />
        </details>
      </section>
    </>
  );
}
