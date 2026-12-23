"use client";
import { useState } from "react";
import { useLibrary } from "./provider";
import { Modal } from "./ui/dialog";
export function AlbumPicker({
  ids,
  close,
  done,
}: {
  ids: string[];
  close: () => void;
  done: () => void;
}) {
  const { albums, saveAlbum } = useLibrary();
  const [selected, setSelected] = useState(() =>
    albums
      .filter((a) => ids.every((id) => a.ids.includes(id)))
      .map((a) => a.id),
  );
  const [changed, setChanged] = useState<string[]>([]);
  return (
    <Modal
      title={ids.length === 1 ? "Manage albums" : "Add to albums"}
      close={close}
    >
      <form
        className="editor"
        onSubmit={async (e) => {
          e.preventDefault();
          const title = String(new FormData(e.currentTarget).get("new")).trim();
          for (const a of albums) {
            if (!changed.includes(a.id)) continue;
            if (
              !(await saveAlbum({
                ...a,
                ids: selected.includes(a.id)
                  ? [...new Set([...a.ids, ...ids])]
                  : a.ids.filter((id) => !ids.includes(id)),
              }))
            )
              return;
          }
          if (
            title &&
            !(await saveAlbum({
              id: crypto.randomUUID(),
              title,
              description: "",
              ids,
            }))
          )
            return;
          done();
        }}
      >
        {albums.map((a) => (
          <label key={a.id}>
            <input
              type="checkbox"
              checked={selected.includes(a.id)}
              onChange={(e) => {
                setChanged([...changed, a.id]);
                setSelected(
                  e.target.checked
                    ? [...selected, a.id]
                    : selected.filter((id) => id !== a.id),
                );
              }}
            />{" "}
            {a.title}
            {!changed.includes(a.id) &&
            !selected.includes(a.id) &&
            ids.some((id) => a.ids.includes(id))
              ? " (partial)"
              : ""}
          </label>
        ))}
        <label>
          New album
          <input name="new" placeholder="Optional title" maxLength={90} />
        </label>
        <button className="action">Save albums</button>
      </form>
    </Modal>
  );
}
