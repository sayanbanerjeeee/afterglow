"use client";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Upload, RotateCcw, X } from "lucide-react";
import { useLibrary } from "./provider";
import { samplePhoto, useScore } from "./score-provider";
import { mediaTypes, sizeLabel } from "@/types/drive";
import { message } from "./drive/client";
import { filenameTime, indiaTime } from "@/types/capture";
import { fingerprint, identifyUpload, send } from "./drive/transfer";

async function inspect(file: File, url: string, demo: boolean) {
  if (!file.type.startsWith("video/")) {
    const image = new Image();
    image.src = url;
    await image.decode();
    return {
      image: url,
      sample: samplePhoto(image),
      width: image.naturalWidth,
      height: image.naturalHeight,
      video: undefined,
      duration: undefined,
    };
  }
  const player = document.createElement("video");
  player.muted = true;
  player.playsInline = true;
  player.preload = demo ? "auto" : "metadata";
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Timed out reading video.")),
        20000,
      );
      const ready = () => {
        clearTimeout(timer);
        resolve();
      };
      if (demo) player.onloadeddata = ready;
      else player.onloadedmetadata = ready;
      player.onerror = () => {
        clearTimeout(timer);
        reject(Error("Browser cannot decode this video."));
      };
      player.src = url;
      player.load();
    });
    const { videoWidth: width, videoHeight: height, duration } = player;
    if (!width || !height || !Number.isFinite(duration))
      throw Error("Missing video metadata.");
    let image = "";
    if (demo) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(896, width);
      canvas.height = Math.max(1, Math.round((canvas.width * height) / width));
      canvas
        .getContext("2d")!
        .drawImage(player, 0, 0, canvas.width, canvas.height);
      image = canvas.toDataURL("image/webp", 0.9);
    }
    return { video: url, image, width, height, duration, sample: undefined };
  } finally {
    player.removeAttribute("src");
    player.load();
  }
}
type Job = {
  file: File;
  id: string;
  state: "queued" | "working" | "done" | "failed" | "cancelled" | "duplicate";
  status: string;
  percent: number;
};
export function UploadPanel({ close }: { close: () => void }) {
  const { samples } = useScore();
  const { demo, memories, user, saveMemory, refresh } = useLibrary();
  const router = useRouter();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const [vault, setVault] = useState(false);
  const active = useRef<AbortController | null>(null);
  const stop = useRef(false);
  const known = useRef(
    new Set(memories.map((m) => m.checksum).filter(Boolean)),
  );
  useEffect(() => {
    return () => {
      stop.current = true;
      active.current?.abort();
    };
  }, []);
  function add(files: FileList | null) {
    if (!files || busy) return;
    const added = Array.from(files).map((file): Job => ({
      file,
      id: crypto.randomUUID(),
      state: "queued",
      status: "Ready",
      percent: 0,
    }));
    setJobs((old) => [...old, ...added]);
  }
  function update(id: string, changes: Partial<Job>) {
    setJobs((old) => old.map((j) => (j.id === id ? { ...j, ...changes } : j)));
  }
  async function run(queue: Job[]) {
    if (busy) return;
    stop.current = false;
    setBusy(true);
    let failures = false;
    let saved = false;
    for (const { id, file: selected } of queue) {
      if (stop.current) break;
      const controller = new AbortController();
      active.current = controller;
      const signal = controller.signal;
      let url = "";
      let keep = false;
      try {
        update(id, { state: "working", status: "Reading media", percent: 0 });
        const file = await identifyUpload(selected);
        signal.throwIfAborted();
        if (!mediaTypes.some((m) => m === file.type) || !file.size)
          throw Error("Unsupported or empty file.");
        url = URL.createObjectURL(file);
        const { image, width, height, duration, video, sample } = await inspect(
          file,
          url,
          demo,
        );
        let last = -1;
        function progress(status: string, percent: number) {
          if (last === percent) return;
          last = percent;
          update(id, { status, percent });
        }
        const hash = await fingerprint(file, signal, (p) =>
          progress("Checking duplicates", Math.round(p * 10)),
        );
        signal.throwIfAborted();
        const stamp =
          filenameTime(file.name) ??
          indiaTime(file.lastModified || Date.now(), "modified");
        const date = stamp.capture;
        let duplicate = known.current.has(hash);
        if (!duplicate && sample) samples.set(hash, sample);
        if (!duplicate && demo) {
          await saveMemory({
            id,
            author: user.name,
            date,
            time: stamp.time,
            timeSource: stamp.source,
            title: file.name.slice(0, 100),
            image,
            video,
            ratio: width / height,
            filename: file.name,
            tags: [],
            notes: [],
            location: "",
            caption: "",
            story: "",
            vault,
            checksum: hash,
          });
          keep = true;
        } else if (!duplicate) {
          update(id, { status: "Uploading original" });
          const result = await send(
            file,
            { width, height, date, duration, vault, hash },
            signal,
            (p) => progress("Uploading original", 10 + Math.floor(89 * p)),
          );
          duplicate = !!result.duplicate;
        }
        known.current.add(hash);
        if (!duplicate) saved = true;
        update(id, {
          state: duplicate ? "duplicate" : "done",
          percent: 100,
          status: duplicate
            ? "Already in collection"
            : demo
              ? "Added to demo"
              : "Saved in Drive",
        });
      } catch (e) {
        failures = true;
        update(id, {
          state: signal.aborted ? "cancelled" : "failed",
          status: signal.aborted ? "Cancelled" : message(e),
        });
      } finally {
        if (url && !keep) URL.revokeObjectURL(url);
        active.current = null;
      }
    }
    if (!demo && saved) await refresh();
    setBusy(false);
    if (demo && !failures && !stop.current) {
      close();
      router.push("/gallery");
    }
  }
  const queued = jobs.filter((j) => j.state === "queued");
  return (
    <div className="upload-list">
      <p>
        {demo
          ? "Demo previews stay in this tab until refresh."
          : "Originals go to the shared Google Drive. Reselect the same file after an interruption to resume."}
      </p>
      {!demo && (
        <Link onClick={close} className="underline" href="/settings/drive">
          Connect or import from Drive
        </Link>
      )}
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(e.dataTransfer.files);
        }}
      >
        <Upload size={22} />
        <span>Choose photos or videos</span>
        <small>or drop files here</small>
        <input
          aria-label="Choose media"
          type="file"
          name="photo"
          accept={mediaTypes.join(",")}
          multiple
          disabled={busy}
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      <label>
        <input
          type="checkbox"
          disabled={busy}
          checked={vault}
          onChange={(e) => setVault(e.target.checked)}
        />{" "}
        Save in Vault
      </label>
      {jobs.map((j) => (
        <div className="job" key={j.id} data-state={j.state}>
          <div>
            {j.file.name}
            <small>
              {sizeLabel(j.file.size)} · {j.status}{" "}
              {j.state === "working" && j.percent + "%"}
            </small>
            <div
              className="progress-line"
              role="progressbar"
              aria-label={j.file.name}
              aria-valuenow={j.percent}
            >
              <i style={{ transform: "scaleX(" + j.percent / 100 + ")" }} />
            </div>
          </div>
          {j.state === "working" && (
            <button
              aria-label="Cancel upload"
              onClick={() => active.current?.abort()}
            >
              <X />
            </button>
          )}
          {!busy && j.state === "queued" && (
            <button
              aria-label="Remove file"
              onClick={() => setJobs(jobs.filter((x) => x !== j))}
            >
              <X />
            </button>
          )}
          {!busy && ["cancelled", "failed"].includes(j.state) && (
            <button aria-label="Retry upload" onClick={() => run([j])}>
              <RotateCcw />
            </button>
          )}
        </div>
      ))}
      {!!queued.length && !busy && (
        <button className="action" onClick={() => run(queued)}>
          {demo ? "Add to gallery" : "Upload originals"}
        </button>
      )}
      {busy && (
        <button
          onClick={() => {
            stop.current = true;
            active.current?.abort();
          }}
        >
          Stop queue
        </button>
      )}
      {!busy && jobs.some((j) => j.state === "done") && (
        <button
          className="action"
          onClick={() => {
            close();
            router.push("/gallery");
          }}
        >
          View gallery
        </button>
      )}
    </div>
  );
}
