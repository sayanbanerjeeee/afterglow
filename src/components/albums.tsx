"use client";
import { CueEditor } from "./score-controls";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ArrowLeft,
  Plus,
  Pencil,
  Trash2,
  Images,
} from "lucide-react";
import type { Album } from "@/types/memory";
import { Couple, Mode, useLibrary } from "./provider";
import Gallery from "./gallery";
import { Photo } from "./media";
import { Modal } from "./ui/dialog";
import { Confirm } from "./ui/confirm";
function Editor({ album, close }: { album?: Album; close: () => void }) {
  const { memories, saveAlbum } = useLibrary();
  const [ids, setIds] = useState(album?.ids || []);
  const [cover, setCover] = useState(album?.cover);
  return (
    <Modal title={album ? "Edit album" : "New album"} close={close}>
      <form
        className="editor"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          if (
            await saveAlbum({
              id: album?.id || crypto.randomUUID(),
              title: String(form.get("title")).trim(),
              description: String(form.get("description")).trim(),
              ids,
              cover,
            })
          )
            close();
        }}
      >
        <label>
          Album title
          <input
            name="title"
            required
            pattern=".*\S.*"
            maxLength={90}
            defaultValue={album?.title}
          />
        </label>
        <label>
          Description
          <textarea name="description" defaultValue={album?.description} />
        </label>
        <p className="label">Memories · choose one cover</p>
        <div className="album-picker">
          {memories.map((m) => (
            <div key={m.id}>
              <label>
                <input
                  type="checkbox"
                  checked={ids.includes(m.id)}
                  onChange={(e) =>
                    setIds(
                      e.target.checked
                        ? [...ids, m.id]
                        : ids.filter((x) => x !== m.id),
                    )
                  }
                />
                <Photo item={m} />
                {m.title}
              </label>
              {ids.includes(m.id) && (
                <label>
                  <input
                    type="radio"
                    name="cover"
                    aria-label={"Cover: " + m.title}
                    checked={
                      (ids.includes(cover ?? "") ? cover : ids[0]) === m.id
                    }
                    onChange={() => setCover(m.id)}
                  />{" "}
                  Cover
                </label>
              )}
            </div>
          ))}
        </div>
        <button className="action">
          {album ? "Save changes" : "Create album"}
        </button>
      </form>
    </Modal>
  );
}
export function Albums() {
  const { albums, memories } = useLibrary();
  const [creating, create] = useState(false);
  return (
    <section className="archive">
      <div className="archive-header">
        <div>
          <span className="label">
            <Couple /> · <Mode />
          </span>
          <h1 className="heading">
            Albums <sup>{albums.length}</sup>
          </h1>
        </div>
        <button className="action" onClick={() => create(true)}>
          <Plus size={18} />
          New album
        </button>
      </div>
      <Link className="label underline" href="/vault">
        Manage private albums
      </Link>
      {!albums.length && <p>Create an album to gather your memories.</p>}
      <div className="album-shelf">
        {albums.map((a) => {
          const cover = memories.find((m) => m.id === a.cover);
          return (
            <Link key={a.id} href={"/albums/" + a.id}>
              {cover ? (
                <Photo item={cover} />
              ) : (
                <span className="photo">
                  <Images />
                </span>
              )}
              <span className="label">
                {a.ids.length} {a.ids.length === 1 ? "memory" : "memories"}
              </span>
              <h2>{a.title}</h2>
              <p>{a.description}</p>
            </Link>
          );
        })}
      </div>
      {creating && <Editor close={() => create(false)} />}
    </section>
  );
}
export function AlbumPage({ id }: { id: string }) {
  const { albums, deleteAlbum, pins } = useLibrary();
  const album = albums.find((a) => a.id === id);
  const [panel, show] = useState<"edit" | "delete" | null>(null);
  const router = useRouter();
  if (!album)
    return (
      <div className="empty">
        {pins.some((p) => p.id === id) ? (
          <Link href="/vault">
            Album locked. Unlock in Vault{" "}
            <ArrowUpRight size={16} className="inline" />
          </Link>
        ) : (
          <>
            Album unavailable. <Link href="/albums">Browse albums</Link>
          </>
        )}
      </div>
    );
  return (
    <section className="archive">
      <div className="archive-header">
        <div>
          <Link className="label" href="/albums">
            <ArrowLeft className="inline" size={15} /> Albums · <Mode />
          </Link>
          <h1 className="heading">{album.title}</h1>
          <p>{album.description}</p>
        </div>
        <div className="flex items-center gap-4">
          <button className="label" onClick={() => show("edit")}>
            <Pencil size={17} />
            Edit album
          </button>
          <button aria-label="Delete album" onClick={() => show("delete")}>
            <Trash2 size={18} />
          </button>
        </div>
      </div>
      <CueEditor key={album.id} album={album} />
      <Gallery album={album} />
      {panel === "edit" && <Editor album={album} close={() => show(null)} />}
      {panel === "delete" && (
        <Confirm
          title="Delete album"
          message={
            pins.some((p) => p.id === id)
              ? "Removing this album also removes its PIN protection. Other album PINs still apply. Originals will stay in the collection."
              : "All original memories will stay in the gallery."
          }
          close={() => show(null)}
          confirm={async () => {
            if (await deleteAlbum(id)) router.replace("/albums");
          }}
        />
      )}
    </section>
  );
}
