"use client";
import { useEffect, useState, useRef } from "react";
import { useLibrary } from "@/components/provider";
import { Page } from "@/components/collection";
import { Importer } from "@/components/drive/picker";
import { request, message } from "@/components/drive/client";
import { fingerprint, send } from "@/components/drive/transfer";
import {
  useScore,
  scoreRequest,
  inferFallback,
} from "@/components/score-provider";
import { TimeInputs, readTimes, stamp } from "@/components/score-controls";
import {
  audioTypes,
  moods,
  matchFile,
  available,
  makeCue,
  type Feeling,
  type Track,
} from "@/types/score";
import type { DriveStatus } from "@/types/drive";
type Candidate = {
  id: string;
  name: string;
  sha256Checksum?: string;
  modifiedTime: string;
};
type Scan = { folder: string; tracks: Track[]; files: Candidate[] };
const placeholder: Track = {
  id: "",
  title: "",
  primary: "Romantic",
  secondary: [],
  start: 0,
  end: null,
  gain: 1,
  intensity: 0.55,
  disabled: false,
};
function TrackEditor({
  track,
  files,
  close,
}: {
  track: Track;
  files: Candidate[];
  close: () => void;
}) {
  const s = useScore();
  const [notice, say] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, pick] = useState("");
  async function save(form: FormData, action: string) {
    setBusy(true);
    try {
      const destructive = action === "remove" || action === "unlink";
      if (
        (destructive || (selected && track.file)) &&
        !confirm("Change this recording link? The original stays in Drive.")
      )
        return;
      const primary = String(form.get("primary")) as Feeling;
      const title = String(form.get("title")).trim();
      if (!title) throw Error("Enter a title.");
      let edited: Track = {
        ...track,
        id: track.id || crypto.randomUUID(),
        title,
        artist: String(form.get("artist")),
        film: String(form.get("film")),
        primary,
        secondary: form
          .getAll("secondary")
          .filter((m) => m !== primary) as Feeling[],
        intensity: Number(form.get("intensity")),
        gain: Number(form.get("gain")),
        disabled: form.has("disabled"),
        removed: action === "remove",
        ...readTimes(form, track.file?.duration ?? Infinity),
      };
      if (destructive) delete edited.file;
      if (!s.demo)
        edited = await scoreRequest<Track>({
          type: "track",
          track: edited,
          unlink: destructive,
        });
      s.updateTrack(edited);
      if (selected && !destructive) {
        const mapped = await scoreRequest<Track>({
          type: "map",
          id: edited.id,
          file: selected,
        });
        s.updateTrack(mapped);
      }
      close();
    } catch (e) {
      say(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="grid gap-3 py-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save(
          new FormData(e.currentTarget),
          (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ||
            "save",
        );
      }}
    >
      <label>
        Song title
        <input required name="title" defaultValue={track.title} />
      </label>
      <label>
        Artist
        <input name="artist" defaultValue={track.artist} />
      </label>
      <label>
        Album or film
        <input name="film" defaultValue={track.film} />
      </label>
      <label>
        Primary mood
        <select name="primary" defaultValue={track.primary}>
          {moods.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Other moods</legend>
        <div className="flex flex-wrap gap-3">
          {moods.map((m) => (
            <label key={m}>
              <input
                type="checkbox"
                name="secondary"
                value={m}
                defaultChecked={track.secondary.includes(m)}
              />
              {m}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex gap-5">
        <label>
          Intensity
          <input
            type="number"
            min="0"
            max="1"
            step=".01"
            name="intensity"
            defaultValue={track.intensity}
          />
        </label>
        <label>
          Volume multiplier
          <input
            type="number"
            min=".1"
            max="2"
            step="any"
            name="gain"
            defaultValue={track.gain}
          />
        </label>
      </div>
      <TimeInputs track={track} />
      <label>
        <input
          name="disabled"
          type="checkbox"
          defaultChecked={track.disabled}
        />{" "}
        Disable song
      </label>
      {!s.demo && (
        <label>
          Recording
          <select value={selected} onChange={(e) => pick(e.target.value)}>
            <option value="">{track.file?.name || "Choose a file"}</option>
            {files.map((f) => (
              <option value={f.id} key={f.id}>
                {f.name} · {f.id.slice(-5)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex gap-4 flex-wrap">
        <button disabled={busy} value="save">
          Save
        </button>
        <button disabled={busy} type="button" onClick={close}>
          Cancel
        </button>
        {track.file && (
          <button disabled={busy} value="unlink">
            Unlink
          </button>
        )}
        {track.id && (
          <button disabled={busy} value="remove">
            Remove song
          </button>
        )}
      </div>
      <p role="alert">{notice}</p>
    </form>
  );
}
export default function Manage() {
  const s = useScore(),
    { demo } = useLibrary();
  const [info, status] = useState<DriveStatus>();
  const [folder, setFolder] = useState("");
  const [files, list] = useState<Candidate[]>([]);
  const [busy, work] = useState(false);
  const [progress, show] = useState("");
  const [issues, warn] = useState<string[]>([]);
  const [editor, edit] = useState<Track>();
  const [abort, setAbort] = useState<AbortController | null>(null);
  const scanned = useRef(false);
  const tracks = s.data.tracks.filter((t) => !t.removed);
  const unlinked = files.filter(
    (f) => !tracks.some((t) => t.file?.id === f.id && !t.file.missing),
  );
  async function scan(auto = true, errors: string[] = []) {
    if (demo) return;
    work(true);
    show("Checking Soundtracks…");
    try {
      const result = await scoreRequest<Scan>({ type: "scan" });
      setFolder(result.folder);
      list(result.files);
      const seen = new Set<string>();
      for (const f of result.files) {
        const target = matchFile(f.name, result.tracks);
        const linked = result.tracks.find((t) => t.file?.id === f.id);
        if (f.sha256Checksum && seen.has(f.sha256Checksum)) {
          errors.push("Duplicate recording · " + f.name);
          continue;
        }
        if (f.sha256Checksum) seen.add(f.sha256Checksum);
        if (linked && !linked.file?.missing) continue;
        if (!auto || !target || target.skipAuto || (target.file && !linked))
          continue;
        if (
          result.files.filter(
            (x) => matchFile(x.name, result.tracks)?.id === target.id,
          ).length > 1
        ) {
          errors.push("Choose a version for " + target.title);
          continue;
        }
        show("Connecting " + target.title);
        try {
          const t = await scoreRequest<Track>({
            type: "map",
            id: target.id,
            file: f.id,
          });
          Object.assign(target, t);
        } catch (e) {
          errors.push(f.name + " · " + message(e));
        }
      }
      s.replaceTracks(result.tracks);
      show("Folder checked.");
    } catch (e) {
      show(message(e));
    } finally {
      warn(errors);
      work(false);
    }
  }
  useEffect(() => {
    if (demo) return;
    request<DriveStatus>("")
      .then(status)
      .catch((e) => show(message(e)));
  }, [demo]);
  useEffect(() => {
    if (!demo && s.ready && info?.connected && !scanned.current) {
      scanned.current = true;
      void scan();
    }
    // Run one scan per management visit, not after every track update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, s.ready, info?.connected]);
  async function upload(batch: File[]) {
    const controller = new AbortController();
    setAbort(controller);
    work(true);
    const errors: string[] = [];
    const seen = new Set(files.map((f) => f.sha256Checksum).filter(Boolean));
    for (const [index, original] of batch.entries()) {
      if (controller.signal.aborted) break;
      try {
        const mime =
          original.type ||
          (
            {
              mp3: "audio/mpeg",
              m4a: "audio/mp4",
              wav: "audio/wav",
              flac: "audio/flac",
              ogg: "audio/ogg",
              aac: "audio/aac",
            } as Record<string, string>
          )[original.name.split(".").pop()!.toLowerCase()];
        if (
          !audioTypes.some((t) => t === mime) ||
          original.size > 128 * 1024 ** 2 ||
          !original.size
        )
          throw Error("Choose a supported recording up to 128 MB.");
        const file = original.type
          ? original
          : new File([original], original.name, { type: mime });
        const label = index + 1 + " / " + batch.length + " · " + file.name;
        show(label);
        const hash = await fingerprint(file, controller.signal, () => {});
        if (seen.has(hash)) throw Error("Duplicate recording.");
        if (demo) {
          const track = matchFile(file.name, tracks);
          if (!track)
            throw Error("Rename the file to match a song title in demo mode.");
          const { parseBlob } = await import("music-metadata");
          const { format, common } = await parseBlob(file, { duration: true });
          if (!format.duration) throw Error("Missing duration.");
          s.demoFile(
            {
              ...track,
              artist: common.artist,
              film: track.film || common.album,
              file: {
                id: hash,
                name: file.name,
                hash,
                size: file.size,
                mime,
                duration: format.duration,
              },
            },
            file,
          );
        } else {
          await send(
            file,
            {
              hash,
              vault: false,
            },
            controller.signal,
            (n) => show(label + " · " + Math.round(100 * n) + "%"),
          );
        }
        seen.add(hash);
      } catch (e) {
        errors.push(original.name + " · " + message(e));
      }
    }
    setAbort(null);
    if (!demo) await scan(true, errors);
    else {
      work(false);
      show("Demo files stay in this tab.");
      warn(errors);
    }
  }
  return (
    <Page title="Soundtracks">
      <div className="score soundtrack-library">
        <p className="label">
          {tracks.filter((t) => t.file && !t.file.missing).length} /{" "}
          {tracks.length} connected
        </p>
        <p>
          {demo
            ? "Demo · Match filenames to titles. Files stay in this tab."
            : "Upload authorised audio here, or grant access to recordings already inside Afterglow / Soundtracks."}
        </p>
        {folder && (
          <a
            target="_blank"
            rel="noreferrer"
            href={"https://drive.google.com/drive/folders/" + folder}
          >
            Open Soundtracks in Drive
          </a>
        )}
        <label>
          Upload recordings
          <input
            type="file"
            accept="audio/*,.m4a,.mp3"
            multiple
            disabled={busy || !s.ready}
            onChange={(e) => {
              const batch = Array.from(e.target.files || []);
              if (batch.length) void upload(batch);
              e.target.value = "";
            }}
          />
        </label>
        <div className="flex flex-wrap gap-5">
          {!demo && (
            <button disabled={busy} onClick={() => scan()}>
              Scan and match files
            </button>
          )}
          {busy && abort && (
            <button onClick={() => abort?.abort()}>Cancel uploads</button>
          )}
          <button disabled={busy} onClick={() => edit(placeholder)}>
            Add song
          </button>
        </div>
        <p role="status">{progress || s.notice}</p>
        {issues.map((issue, i) => (
          <p key={i}>{issue}</p>
        ))}
        {info?.picker && info.email && (
          <Importer
            config={info.picker}
            email={info.email}
            onAudio={() => scan()}
            audioFolder={folder}
          />
        )}
        {unlinked.length > 0 && (
          <details>
            <summary>
              {unlinked.length} unmatched · choose a song below to link or
              replace a file
            </summary>
            {unlinked.map((f) => (
              <p key={f.id}>
                {f.name} · {f.id.slice(-5)}
              </p>
            ))}
          </details>
        )}
        {editor && !editor.id && (
          <TrackEditor
            track={editor}
            files={unlinked}
            close={() => edit(undefined)}
          />
        )}
        {tracks.map((t) => (
          <section className="song" key={t.id}>
            <div className="flex items-center justify-between gap-3">
              <button disabled={busy} onClick={() => edit(t)}>
                {t.title}
              </button>
              <span className="label">
                {t.disabled
                  ? "Disabled"
                  : available(t)
                    ? stamp(t.file!.duration)
                    : "Missing"}
              </span>
            </div>
            <div className="flex flex-wrap gap-4 items-center">
              <span>{t.primary}</span>
              <button disabled={busy} onClick={() => edit(t)}>
                Edit
              </button>
              {available(t) && (
                <>
                  <button
                    onClick={() =>
                      s.previewing && s.playing === t.id
                        ? s.endPreview()
                        : s.play(makeCue(inferFallback, t), true)
                    }
                  >
                    {s.previewing && s.playing === t.id
                      ? "Stop preview"
                      : "Preview"}
                  </button>
                  <button
                    aria-pressed={s.prefs.liked.includes(t.id)}
                    onClick={() =>
                      s.prefer({
                        liked: s.prefs.liked.includes(t.id)
                          ? s.prefs.liked.filter((x) => x !== t.id)
                          : [...s.prefs.liked, t.id],
                      })
                    }
                  >
                    {s.prefs.liked.includes(t.id) ? "Preferred" : "Prefer"}
                  </button>
                </>
              )}
            </div>
            {editor?.id === t.id && (
              <TrackEditor
                track={t}
                files={unlinked}
                close={() => edit(undefined)}
              />
            )}
          </section>
        ))}
        {s.data.tracks
          .filter((t) => t.removed)
          .map((t) => (
            <button
              key={t.id}
              onClick={async () => {
                try {
                  const track = { ...t, removed: false };
                  s.updateTrack(
                    demo ? track : await scoreRequest({ type: "track", track }),
                  );
                } catch (e) {
                  show(message(e));
                }
              }}
            >
              Restore {t.title}
            </button>
          ))}
      </div>
    </Page>
  );
}
