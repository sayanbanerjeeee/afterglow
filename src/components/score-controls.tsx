"use client";
import { useState } from "react";
import Link from "next/link";
import { Volume2, VolumeX, Play, Pause } from "lucide-react";
import { useScore, inferFallback } from "./score-provider";
import {
  checkCue,
  makeCue,
  moods,
  type Feeling,
  type Cue,
  type Track,
} from "@/types/score";
import type { Album, Memory } from "@/types/memory";
export function ScoreControls({ close }: { close: () => void }) {
  const s = useScore();
  const { prefs: p, prefer, choices } = s;
  const current = choices.find((t) => t.id === s.playing);
  const running = s.enabled && !p.paused && !s.blocked;
  const Icon = running ? Pause : Play;
  return (
    <div className="score">
      <div className="flex gap-2 items-center">
        <select
          aria-label="Playback mode"
          value={p.mode}
          onChange={(e) => prefer({ mode: e.target.value })}
        >
          {["Adaptive", "Continuous", "Manual"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button
          disabled={!choices.length}
          aria-label={running ? "Pause soundtrack" : "Play soundtrack"}
          onClick={() => (running ? s.pause() : s.play())}
        >
          <Icon size={18} />
        </button>
        <button
          aria-label={p.muted ? "Unmute soundtrack" : "Mute soundtrack"}
          onClick={() => prefer({ muted: !p.muted })}
        >
          {p.muted ? <VolumeX /> : <Volume2 />}
        </button>
      </div>
      <input
        type="range"
        aria-label="Soundtrack volume"
        min="0"
        max="1"
        step=".01"
        value={p.volume}
        onChange={(e) =>
          prefer({ volume: Number(e.target.value), muted: false })
        }
      />
      {p.mode !== "Adaptive" && choices.length > 0 && (
        <select
          aria-label="Select song"
          value={p.manual || ""}
          onChange={(e) => {
            const t = choices.find((t) => t.id === e.target.value);
            prefer({ manual: e.target.value });
            if (t) s.play(makeCue(inferFallback, t));
          }}
        >
          <option disabled value="">
            Choose a song
          </option>
          {choices.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      )}
      {current ? (
        <p>
          {current.title} {p.paused ? "· Paused" : ""}
          {current.file?.artwork && (
            <a
              className="ml-2"
              target="_blank"
              rel="noreferrer"
              href={"/api/soundtracks/" + current.id + "?artwork"}
            >
              Artwork
            </a>
          )}
        </p>
      ) : (
        running && (
          <p>{s.notice ? "Playback interrupted" : "Preparing soundtrack…"}</p>
        )
      )}
      {s.previewing && <button onClick={s.endPreview}>End preview</button>}
      <Link className="underline" href="/settings/soundtracks" onClick={close}>
        Manage soundtracks · {choices.length}/
        {s.data.tracks.filter((t) => !t.removed).length}
      </Link>
      {s.notice && (
        <p role="status">
          {s.notice} <button onClick={s.retry}>Retry</button>
        </p>
      )}
    </div>
  );
}
export function stamp(n: number | null) {
  return n === null
    ? ""
    : Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
}
export function seconds(value: string) {
  const parts = value.trim().split(":");
  if (!/^\d+(:[0-5]\d)?$/.test(value.trim())) return NaN;
  return parts.length === 2
    ? Number(parts[0]) * 60 + Number(parts[1])
    : Number(parts[0]);
}
export function TimeInputs({ track }: { track: Pick<Track, "start" | "end"> }) {
  return (
    <div className="flex gap-4">
      <label>
        Start
        <input
          name="start"
          placeholder="0:00"
          defaultValue={stamp(track.start)}
        />
      </label>
      <label>
        End · optional
        <input name="end" placeholder="mm:ss" defaultValue={stamp(track.end)} />
      </label>
    </div>
  );
}
export function readTimes(form: FormData, duration: number) {
  const start = seconds(String(form.get("start") || "0")),
    end = form.get("end") ? seconds(String(form.get("end"))) : null;
  if (!checkCue(start, end, duration))
    throw Error("Use mm:ss within the song, with the end after the start.");
  return { start, end };
}
export function CueEditor({
  memory,
  album,
}: {
  memory?: Memory;
  album?: Album;
}) {
  const s = useScore();
  const [open, show] = useState(false);
  const saved = memory ? s.data.photos[memory.id] : s.data.albums[album!.id];
  return (
    <details
      className="score cue-editor"
      onToggle={(e) => show(e.currentTarget.open)}
    >
      <summary className="cursor-pointer">
        Soundtrack ·{" "}
        {saved?.method === "off"
          ? "Off"
          : s.choices.find((t) => t.id === saved?.track)?.title ||
            saved?.profile.primary ||
            "Choose"}
      </summary>
      {open && (
        <CueForm
          key={JSON.stringify(saved)}
          memory={memory}
          album={album}
          saved={saved}
        />
      )}
    </details>
  );
}
function CueForm({
  memory,
  album,
  saved,
}: {
  memory?: Memory;
  album?: Album;
  saved?: Cue;
}) {
  const s = useScore();
  const [song, choose] = useState(saved?.track || "");
  const [mood, edit] = useState(saved?.profile.primary || "Romantic");
  const [message, say] = useState("");
  const t = s.choices.find((t) => t.id === song);
  const id = memory?.id || album!.id;
  async function submit(form: FormData, action: string) {
    try {
      const profile = {
        ...(saved?.profile || inferFallback),
        primary: mood,
        confidence: 1,
        secondary: (saved?.profile.secondary || []).filter((x) => x !== mood),
      };
      let cue: Cue = makeCue(profile, t);
      if (action === "auto" && memory) cue = s.matching(memory);
      else if (action === "new" && memory)
        cue = s.matching(memory, profile, saved?.track || undefined);
      else if (action === "none" || action === "off")
        cue = { ...makeCue(profile), method: action };
      else if (!t && memory) {
        cue = s.matching(memory, profile);
        cue.method = "mood";
      } else {
        cue.method = album ? "album" : "manual";
        cue.continuous = !!album && form.has("continuous");
        if (t) Object.assign(cue, readTimes(form, t.file!.duration));
      }
      if (action === "preview") {
        if (!cue.track) throw Error("Choose a connected song first.");
        s.play(cue, true);
        return;
      }
      if (s.previewing) s.endPreview();
      await s.save([{ id, cue }], !!album);
      say("Soundtrack saved.");
    } catch (e) {
      say((e as Error).message);
    }
  }
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(
          new FormData(e.currentTarget),
          (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ||
            "save",
        );
      }}
    >
      {saved && (
        <p>
          {saved.method === "auto" ? "Suggested" : "Saved"} ·{" "}
          {[saved.profile.primary, ...saved.profile.secondary].join(", ")} ·{" "}
          {Math.round(saved.profile.confidence * 100)}% confidence
        </p>
      )}
      <label>
        Mood
        <select
          value={mood}
          onChange={(e) => {
            edit(e.target.value as Feeling);
            choose("");
          }}
        >
          {moods.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        Song
        <select value={song} onChange={(e) => choose(e.target.value)}>
          <option value="">Match this mood</option>
          {s.choices.map((t) => (
            <option value={t.id} key={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </label>
      {t && (
        <>
          <TimeInputs key={song} track={saved?.track === song ? saved : t} />
          <p>Duration {stamp(t.file!.duration)}</p>
        </>
      )}
      {album && (
        <label>
          <input
            type="checkbox"
            name="continuous"
            defaultChecked={saved?.continuous}
          />{" "}
          Keep one song throughout this album
        </label>
      )}
      <div className="flex flex-wrap gap-3">
        <button value="save">Save</button>
        {s.previewing ? (
          <button type="button" onClick={s.endPreview}>
            End preview
          </button>
        ) : (
          <button disabled={!t} value="preview">
            Preview
          </button>
        )}
        {memory && (
          <>
            <button value="new">Regenerate</button>
            <button value="auto">Restore automatic</button>
            <button value="off">Disable music</button>
          </>
        )}
        <button value="none">Remove assignment</button>
      </div>
      <Link className="underline" href="/settings/soundtracks">
        Manage songs
      </Link>
      <p role="status">{message}</p>
    </form>
  );
}
