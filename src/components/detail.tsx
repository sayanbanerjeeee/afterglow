"use client";
import { usePhotoMusic } from "./music";
import { CueEditor } from "./score-controls";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useRef, useLayoutEffect } from "react";
import {
  ArrowLeft,
  Download,
  Maximize2,
  Pencil,
  Trash2,
  Plus,
  MapPin,
  Send,
} from "lucide-react";
import { Mode, useLibrary } from "./provider";
import { dateLabel, displayTitle, type Memory } from "@/types/memory";
import { arrive } from "@/museum/handoff";
import { Favourite, Media, Tile, Viewer } from "./media";
import { AlbumPicker } from "./membership";
import { Modal } from "./ui/dialog";
import { Confirm } from "./ui/confirm";
import { post, message, request } from "./drive/client";
import type { DriveStatus } from "@/types/drive";
function DeleteDriveMemory({
  item,
  close,
  unlink,
}: {
  item: Memory;
  close: () => void;
  unlink: () => Promise<void>;
}) {
  const { refresh } = useLibrary();
  const router = useRouter();
  const [owner, setOwner] = useState(false),
    [warning, setWarning] = useState(""),
    [trash, setTrash] = useState(false),
    [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    request<DriveStatus>("")
      .then((info) => setOwner(info.connected && info.owner && !info.error))
      .catch(() =>
        setWarning("Drive unavailable. Only the reference can be removed."),
      );
  }, []);
  return (
    <Modal
      title={trash ? "Move original to trash?" : "Remove memory?"}
      close={close}
    >
      <p>
        {trash
          ? "This moves the original Google Drive file to trash for everyone who uses it, including outside Afterglow. The memory and notes will also be removed."
          : "Removing the reference deletes the memory, notes and album links from Afterglow. The original stays in Drive."}
      </p>
      {warning && <p role="alert">{warning}</p>}
      <div className="drive-actions">
        <button
          disabled={busy}
          className="action"
          onClick={async () => {
            setBusy(true);
            try {
              if (trash) {
                await post({ type: "trash", id: item.id });
                await refresh();
                router.replace("/gallery");
              } else await unlink();
            } catch (e) {
              setWarning(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {trash ? "Confirm Drive trash" : "Remove reference only"}
        </button>
        {owner && !trash && (
          <button disabled={busy} onClick={() => setTrash(true)}>
            Move Drive original to trash…
          </button>
        )}
        <button disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
function Editor({ item, close }: { item: Memory; close: () => void }) {
  const { saveMemory } = useLibrary();
  return (
    <Modal title="Edit memory" close={close}>
      <form
        className="editor"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget),
            get = (key: string) => String(form.get(key)).trim();
          if (
            await saveMemory({
              ...item,
              title: get("title"),
              date: get("date"),
              caption: get("caption"),
              story: get("story"),
              vault: form.has("vault"),
              location: get("location"),
              tags: [
                ...new Set(
                  get("tags")
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                ),
              ],
            })
          )
            close();
        }}
      >
        <label>
          Title
          <input
            name="title"
            defaultValue={item.title}
            pattern=".*\S.*"
            required
            maxLength={150}
          />
        </label>
        <label>
          Capture date
          <input type="date" name="date" defaultValue={item.date} required />
        </label>
        <label>
          Location
          <input name="location" defaultValue={item.location} />
        </label>
        <label>
          Description
          <textarea name="caption" defaultValue={item.caption} />
        </label>
        <label>
          Personal story
          <textarea
            name="story"
            aria-label="Personal story"
            defaultValue={item.story}
          />
        </label>
        <label>
          Tags, separated by commas
          <input name="tags" defaultValue={item.tags.join(", ")} />
        </label>
        <label>
          <input name="vault" type="checkbox" defaultChecked={item.vault} />{" "}
          Mark for shared vault (no additional PIN)
        </label>
        <button className="action">Save changes</button>
      </form>
    </Modal>
  );
}
function Notes({ item }: { item: Memory }) {
  const { note, user, demo } = useLibrary();
  const [editing, edit] = useState<number | null>(null);
  const [deleting, ask] = useState<number | null>(null);
  return (
    <section className="notes">
      <h2>Love notes</h2>
      {item.notes.map((n, i) => (
        <blockquote key={i}>
          {n.text}
          <footer className="label">
            — {n.author}
            {(demo || user.id === n.authorId) && (
              <span className="flex gap-4">
                <button
                  aria-label={"Edit note " + (i + 1)}
                  onClick={() => edit(i)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  aria-label={"Remove note " + (i + 1)}
                  onClick={() => ask(i)}
                >
                  <Trash2 size={15} />
                </button>
              </span>
            )}
          </footer>
        </blockquote>
      ))}
      {deleting !== null && item.notes[deleting] && (
        <Confirm
          title="Delete note"
          message={item.notes[deleting].text}
          close={() => ask(null)}
          confirm={async () => {
            if (await note(item, item.notes[deleting], deleting, true))
              ask(null);
          }}
        />
      )}
      {editing !== null && item.notes[editing] && (
        <Modal title="Edit note" close={() => edit(null)}>
          <form
            className="editor"
            onSubmit={async (e) => {
              e.preventDefault();
              const text = String(
                new FormData(e.currentTarget).get("text"),
              ).trim();
              if (
                text &&
                (await note(item, { ...item.notes[editing], text }, editing))
              )
                edit(null);
            }}
          >
            <label>
              Note
              <textarea
                name="text"
                required
                maxLength={600}
                defaultValue={item.notes[editing].text}
              />
            </label>
            <button className="action">Save note</button>
          </form>
        </Modal>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const el = e.currentTarget,
            form = new FormData(el),
            text = String(form.get("note")).trim();
          if (
            text &&
            (await note(item, {
              author: demo ? String(form.get("author")) : user.name,
              text,
            }))
          )
            el.reset();
        }}
      >
        <input
          required
          name="note"
          placeholder="Leave a love note…"
          aria-label="Love note"
          maxLength={600}
        />
        {demo && (
          <select name="author" aria-label="Note author">
            <option>Sayan</option>
            <option>Bhumika</option>
          </select>
        )}
        <button aria-label="Add note">
          <Send size={19} />
        </button>
      </form>
    </section>
  );
}
export default function Detail({ id }: { id: string }) {
  const { memories, albums, remove, user } = useLibrary();
  const router = useRouter();
  const item = memories.find((x) => x.id === id);
  const [modal, setModal] = useState<"edit" | "albums" | "delete" | null>(null);
  const [preview, view] = useState("");
  usePhotoMusic(preview ? undefined : item);
  const frame = useRef<HTMLDivElement>(null),
    info = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (frame.current && info.current)
      return arrive(id, frame.current, info.current);
  }, [id]);
  if (!item)
    return (
      <section className="empty">
        Memory unavailable. <Link href="/gallery">Back to gallery</Link>
      </section>
    );
  const membership = albums.filter((a) => a.ids.includes(id));
  const title = displayTitle(item);
  const score = (m: Memory) =>
    Number(m.location === item.location) * 3 +
    membership.filter((a) => a.ids.includes(m.id)).length +
    m.tags.filter((t) => item.tags.includes(t)).length;
  const related = memories
    .filter((m) => m.id !== id)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3);
  const close = () => setModal(null);
  return (
    <article className="memory-page">
      <div className="memory-nav label">
        <Link href="/gallery">
          <ArrowLeft size={15} /> Gallery
        </Link>
        <Link href="/museum">Museum</Link>
        <span>
          <Mode /> collection
        </span>
      </div>
      <div className="spread">
        <div className="plate">
          <div
            className="original"
            ref={frame}
            style={{
              aspectRatio: item.ratio,
              maxWidth: "calc(72dvh * " + item.ratio + ")",
            }}
          >
            <Media item={item} />
            <button
              className="expand-media"
              aria-label="Fullscreen"
              onClick={() => view(id)}
            >
              <Maximize2 size={19} />
            </button>
          </div>
          <div className="plate-tools label">
            <a
              href={item.download || item.video || item.image}
              download={item.filename || true}
            >
              <Download size={17} />
              {item.previewOnly ? "Download preview" : "Download original"}
            </a>
            <button onClick={() => setModal("edit")}>
              <Pencil size={16} />
              Edit
            </button>
            <button
              aria-label="Delete memory"
              onClick={() => setModal("delete")}
            >
              <Trash2 size={17} />
            </button>
          </div>
        </div>
        <div ref={info} className="memory-info">
          <div className="date-line label">
            <time>{dateLabel(item.date, user.format)}</time>
            {item.location && (
              <span>
                <MapPin size={15} />
                {item.location}
              </span>
            )}
            <Favourite item={item} />
          </div>
          {!title ? (
            <h1 className="sr-only">Memory from {dateLabel(item.date, user.format)}</h1>
          ) : (
            <h1>{title}</h1>
          )}
          {item.caption && <p className="caption">{item.caption}</p>}
          {item.story && (
            <section>
              <h2>Our story</h2>
              <p>{item.story}</p>
            </section>
          )}
          <dl>
            {item.driveStatus && (
              <>
                <dt>Google Drive</dt>
                  <dd>{item.driveStatus}</dd>
              </>
            )}
            {item.previewOnly && (
              <>
                <dt>Media</dt>
                <dd>
                  {item.isVideo ? "Video poster" : "Preview only"} · Original
                  not connected
                </dd>
              </>
            )}
            <dt>Uploaded by</dt>
            <dd>{item.author}</dd>
            <dt>Tags</dt>
            <dd>{item.tags.map((t) => "#" + t).join("  ") || "—"}</dd>
            <dt>Albums</dt>
            <dd>
              {membership.map((a) => (
                <Link key={a.id} href={"/albums/" + a.id}>
                  {a.title}
                </Link>
              ))}
              <button
                aria-label="Manage albums"
                onClick={() => setModal("albums")}
              >
                <Plus size={16} />
                {!membership.length && "Add to album"}
              </button>
            </dd>
          </dl>
          {!item.video && !item.isVideo && (
            <CueEditor key={item.id} memory={item} />
          )}
          <Notes item={item} />
        </div>
      </div>
      {!!related.length && (
        <section className="related">
          <h2>Related memories</h2>
          <div>
            {related.map((m) => (
              <Tile key={m.id} item={m} preview={view} />
            ))}
          </div>
        </section>
      )}
      {preview && (
        <Viewer items={memories} initial={preview} close={() => view("")} />
      )}
      {modal === "edit" && <Editor item={item} close={close} />}
      {modal === "albums" && (
        <AlbumPicker ids={[id]} close={close} done={close} />
      )}
      {modal === "delete" && item.driveStatus && (
        <DeleteDriveMemory
          item={item}
          close={close}
          unlink={async () => {
            if (await remove(id)) router.replace("/gallery");
          }}
        />
      )}
      {modal === "delete" && !item.driveStatus && (
        <Confirm
          title="Delete memory"
          message={
            "Remove “" +
            item.title +
            "” and its notes from this collection, including all albums and favourites?"
          }
          close={close}
          confirm={async () => {
            if (await remove(id)) router.replace("/gallery");
          }}
        />
      )}
    </article>
  );
}
