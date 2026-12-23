"use client";
import { usePhotoMusic } from "@/components/music";
import { useEffect, useRef, useState, useEffectEvent, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Mouse,
  MousePointer2,
  Pencil,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Mode, useLibrary } from "@/components/provider";
import Gallery from "@/components/gallery";
import { dateLabel, type Memory } from "@/types/memory";
import type { createMuseum } from "./engine";
import { capacity } from "./poses";
import { depart, previousVisit } from "./handoff";
import ViewToggle from "@/components/ui/view-toggle";
import { Modal } from "@/components/ui/dialog";
import "./museum.css";

export default function Exhibition() {
  const { memories } = useLibrary();
  const photos = useMemo(
    () => memories.filter((m) => !m.isVideo && !m.video),
    [memories],
  );
  const pages = Math.ceil(photos.length / capacity);
  const [requested, setSection] = useState(() => previousVisit()?.section ?? 0);
  const section = Math.min(requested, Math.max(0, pages - 1));
  const [failed, setFailed] = useState(false);
  if (failed || !pages)
    return (
      <>
        <p className="text-center mt-6">
          {failed
            ? "The 3D room couldn’t load. Browse the photos below."
            : "Add a photo to start your exhibition."}{" "}
          <Link className="underline" href="/gallery">
            Open gallery
          </Link>
        </p>
        {pages > 0 && <Gallery view="Museum" museumPhotos={photos} />}
      </>
    );
  return (
    <Room
      key={section}
      photos={photos}
      section={section}
      pages={pages}
      change={setSection}
      fail={setFailed}
    />
  );
}
function Room({
  photos,
  section,
  pages,
  change,
  fail,
}: {
  photos: Memory[];
  section: number;
  pages: number;
  change: (n: number) => void;
  fail: (v: boolean) => void;
}) {
  const { user, renameMemory } = useLibrary();
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createMuseum> | null>(null);
  const [phase, setPhase] = useState("waiting");
  const [focusedId, setFocusedId] = useState<string>();
  const [draft, edit] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const room = useMemo(
    () => photos.slice(section * capacity, (section + 1) * capacity),
    [photos, section],
  );
  const item = room.find((m) => m.id === focusedId);
  usePhotoMusic(item, room, item ? room.indexOf(item) : room.length - 1);
  // Titles stay available to the memory controls without redrawing the date plaque.
  const layoutKey = JSON.stringify(
    room.map((m) => [
      m.id,
      m.ratio,
      m.texture || m.thumbnail || m.image,
      m.date,
      m.location,
      m.checksum,
    ]),
  );
  const currentRoom = useEffectEvent(() =>
    room.map((m) => ({ ...m, date: dateLabel(m.date, user.format) })),
  );
  useEffect(() => {
    for (const m of room) engine.current?.rename(m.id, m.title);
  }, [room]);
  const [[first, last], bounds] = useState([true, false]);
  useEffect(() => {
    let dead = false;
    import("./engine")
      .then(({ createMuseum }) => {
        if (dead || !canvas.current) return;
        engine.current = createMuseum(
          canvas.current,
          currentRoom(),
          {
            ready: (animate) => setPhase(animate ? "entering" : "ready"),
            open: (m, rect, theta, source) => {
              depart(m, rect, { theta, section, id: m.id }, source);
              router.push("/memory/" + m.id);
            },
            focus: (memory) => {
              setPhase("ready");
              setFocusedId(memory?.id);
            },
            bounds: (a, b) =>
              bounds((old) => (old[0] === a && old[1] === b ? old : [a, b])),
            error: () => fail(true),
          },
          previousVisit()?.section === section ? previousVisit() : undefined,
        );
      })
      .catch(() => {
        if (!dead) fail(true);
      });
    return () => {
      dead = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [layoutKey, router, section, fail, user.format]);
  return (
    <section
      aria-label="Memory museum"
      className={"museum " + phase + (item ? " focused" : "")}
    >
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Walk with the arrow keys, scroll or drag. Press Enter to focus the nearest visible photograph and again to open it. Escape to return."
      />
      <div className="veil" aria-hidden={phase !== "waiting"}>
        <span className="wordmark">Afterglow</span>
      </div>
      <div className="room-marker label">
        <Mode /> exhibition{" "}
        {pages > 1 && (
          <>
            <button
              disabled={!section}
              aria-label="Previous room"
              onClick={() => change(section - 1)}
            >
              <ChevronLeft />
            </button>
            {section + 1} / {pages}
            <button
              disabled={section === pages - 1}
              aria-label="Next room"
              onClick={() => change(section + 1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      {item ? (
        <>
          <div className="look label">
            <div className="focus-caption" aria-live="polite">
              <em>{item.title}</em>
              {[dateLabel(item.date, user.format), item.location]
                .filter(Boolean)
                .join(" · ")}
            </div>
            <button
              aria-label="Back to walking"
              onClick={() => engine.current?.back()}
            >
              <X />
            </button>
            <button className="rename-print" onClick={() => edit(item.title)}>
              <Pencil size={16} /> Edit name
            </button>
            <Link
              href={"/memory/" + item.id}
              onNavigate={(event) => {
                event.preventDefault();
                engine.current?.open();
              }}
              aria-label={"Open memory, " + item.title}
            >
              Open memory <ArrowUpRight size={18} />
            </Link>
          </div>
          {draft !== null && (
            <Modal
              title="Edit name"
              close={() => {
                if (!saving) edit(null);
              }}
            >
              <form
                className="editor"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const title = draft.trim();
                  if (!title || saving) return;
                  setSaving(true);
                  try {
                    if (
                      title === item.title ||
                      (await renameMemory(item.id, title))
                    )
                      edit(null);
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <label>
                  Memory name
                  <input
                    required
                    maxLength={150}
                    value={draft}
                    disabled={saving}
                    onChange={(e) => edit(e.target.value)}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <p>The original filename in Drive stays the same.</p>
                <button className="action" disabled={!draft.trim() || saving}>
                  {saving ? "Saving…" : "Save name"}
                </button>
              </form>
            </Modal>
          )}
        </>
      ) : (
        <>
          <div className="museum-title">
            <div>
              <span className="label">You are walking through</span>
            </div>
            <div>
              <h1>Our memories</h1>
            </div>
            <div>
              <Link className="label" href="/gallery">
                Explore the collection <ArrowUpRight size={16} />
              </Link>
            </div>
          </div>
          <div className="room-controls label">
            <button
              disabled={first}
              aria-label="Walk back"
              onClick={() => engine.current?.step(-1)}
            >
              <ArrowLeft />
            </button>
            <ViewToggle view="Museum" />
            <button
              disabled={last}
              aria-label="Walk forward"
              onClick={() => engine.current?.step(1)}
            >
              <ArrowRight />
            </button>
          </div>
          <div className="museum-help label">
            <span>
              <Mouse />
              Scroll or drag to explore
            </span>
            <span>
              <MousePointer2 />
              Click a memory to look closer
            </span>
          </div>
        </>
      )}
    </section>
  );
}
