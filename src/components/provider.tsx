"use client";
import {
  Fragment,
  createContext,
  useContext,
  useState,
  type ReactNode,
  useRef,
  useEffect,
  useEffectEvent,
} from "react";
import type { Album, Memory, Note } from "@/types/memory";
import type { Library, Entry, Profile, VaultOp } from "@/types/library";
import { persist, touchVault } from "@/server/services/actions";
import { Confirm } from "./ui/confirm";
import { Modal } from "./ui/dialog";
type Result = Promise<boolean>;

type Store = Library & {
  refresh: () => Result;
  saveFavourites: (ids: string[], save: boolean) => Result;
  toggle: (id: string) => Result;
  saveMemory: (item: Memory) => Result;
  renameMemory: (id: string, title: string) => Result;
  remove: (id: string) => Result;
  saveAlbum: (album: Album) => Result;
  deleteAlbum: (id: string) => Result;
  note: (memory: Memory, n: Note, index?: number, remove?: boolean) => Result;
  saveEntry: (entry: Entry) => Result;
  deleteEntry: (entry: Entry) => Result;
  readLetter: (entry: Entry) => Result;
  profile: (input: Profile) => Result;
  vault: (operation: VaultOp, target?: string, code?: string) => Result;
};
const Context = createContext<Store | null>(null);
function upsert<T extends { id: string }>(list: T[], item: T) {
  return list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [item, ...list];
}
function normalize(a: Album) {
  return { ...a, cover: a.ids.includes(a.cover ?? "") ? a.cover : a.ids[0] };
}
export function LibraryProvider({
  data,
  children,
}: {
  data: Library;
  children: ReactNode;
}) {
  const [library, set] = useState(data);
  const [error, setError] = useState("");
  const [removal, askRemoval] = useState<{
    message: string;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  function answerRemoval(confirmed: boolean) {
    removal?.resolve(confirmed);
    askRemoval(null);
  }
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  function replaceLibrary(next: Library) {
    // Preserve the mounted museum when only other shared records changed.
    set((prev) =>
      JSON.stringify(prev.memories) === JSON.stringify(next.memories)
        ? { ...next, memories: prev.memories }
        : next,
    );
  }
  async function refresh() {
    if (library.demo) return true;
    if (lock.current) return false;
    lock.current = true;
    try {
      const response = await fetch("/api/collection", { cache: "no-store" });
      if (response.status === 401) location.replace("/login");
      if (!response.ok) throw Error();
      const next: Library = await response.json();
      if (next.user.id !== library.user.id) {
        location.reload();
        return false;
      }
      replaceLibrary(next);
      return true;
    } catch {
      setError(
        "Could not refresh the collection. Reload to see the latest changes.",
      );
      return false;
    } finally {
      lock.current = false;
    }
  }
  async function commit(op: unknown, local: (prev: Library) => Library) {
    if (library.demo) {
      set(local);
      return true;
    }
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const response = await persist(op);
      if (response.favourites) {
        set((prev) => ({ ...prev, favourites: response.favourites }));
        return true;
      }
      if (!response.data) {
        if (response.expired) location.replace("/login");
        setError(response.error);
        return false;
      }
      replaceLibrary(response.data);
      return true;
    } catch {
      setError(
        "The server could not confirm this change. Reload to check your collection.",
      );
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function saveFavourites(ids: string[], save: boolean) {
    return commit({ type: "favourites", ids, save }, (p) => ({
      ...p,
      favourites: save
        ? [...new Set([...ids, ...p.favourites])]
        : p.favourites.filter((id) => !ids.includes(id)),
    }));
  }
  function saveMemory(item: Memory) {
    return commit({ type: "memory", item }, (p) => ({
      ...p,
      memories: upsert(p.memories, item),
    }));
  }
  async function saveAlbum(album: Album) {
    const a = normalize(album);
    const before = library.albums.find((x) => x.id === a.id);
    const kept = new Set(a.ids);
    const removed = before?.ids.filter((id) => !kept.has(id)).length ?? 0;
    if (removed) {
      const protectedAlbum = library.pins.some((p) => p.id === a.id);
      const message =
        "Remove " +
        removed +
        (removed === 1 ? " memory" : " memories") +
        " from “" +
        before?.title +
        "”? Originals will stay in the collection." +
        (protectedAlbum
          ? " This album’s PIN will no longer protect the removed memories."
          : "");
      if (
        !(await new Promise<boolean>((resolve) =>
          askRemoval({ message, resolve }),
        ))
      )
        return false;
    }
    return commit({ type: "album", album: a }, (p) => ({
      ...p,
      albums: upsert(p.albums, a),
      pins: p.pins.map((x) => (x.id === a.id ? { ...x, title: a.title } : x)),
    }));
  }
  function remove(id: string) {
    const item = library.memories.find((m) => m.id === id);
    if (library.demo)
      for (const url of [item?.image, item?.video])
        if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
    return commit({ type: "deleteMemory", id }, (p) => ({
      ...p,
      memories: p.memories.filter((m) => m.id !== id),
      favourites: p.favourites.filter((x) => x !== id),
      albums: p.albums.map((a) =>
        normalize({ ...a, ids: a.ids.filter((x) => x !== id) }),
      ),
    }));
  }
  function note(m: Memory, n: Note, index?: number, remove = false) {
    const notes =
      index === undefined
        ? [...m.notes, n]
        : remove
          ? m.notes.filter((_, i) => i !== index)
          : m.notes.map((old, i) => (index === i ? n : old));
    return commit(
      {
        type: remove ? "deleteNote" : "note",
        memory: m.id,
        body: n.text,
        id: n.id,
      },
      (p) => ({ ...p, memories: upsert(p.memories, { ...m, notes }) }),
    );
  }
  const codes = useRef(new Map<string, string>());
  const open = library.pins.some((p) => p.unlocked);
  async function vault(operation: VaultOp, target = "", code = "") {
    if (library.demo) {
      if (operation === "protect") codes.current.set(target, code);
      else if (operation !== "lock" && codes.current.get(target) !== code) {
        setError("Incorrect PIN.");
        return false;
      }
      if (operation === "remove") codes.current.delete(target);
    }
    return commit(
      { type: "vault", operation, target: target || undefined, code },
      (p) => ({
        ...p,
        pins:
          operation === "protect"
            ? [
                ...p.pins,
                {
                  id: target,
                  title: p.albums.find((a) => a.id === target)!.title,
                  unlocked: false,
                },
              ]
            : operation === "remove"
              ? p.pins.filter((x) => x.id !== target)
              : p.pins.map((x) =>
                  operation === "lock" || x.id === target
                    ? { ...x, unlocked: operation === "unlock" }
                    : x,
                ),
      }),
    );
  }
  const expire = useEffectEvent(async () => {
    if (!(await vault("lock"))) window.location.replace("/vault");
  });
  useEffect(() => {
    if (!open) return;

    let last = Date.now(),
      active = last,
      ending = false;
    const end = () => {
      if (!ending) {
        ending = true;
        void expire();
      }
    };
    if (!library.demo)
      void touchVault()
        .then((ok) => {
          if (!ok) end();
        })
        .catch(end);
    const check = () => {
      if (Date.now() - active >= 300000) end();
    };
    const touch = () => {
      check();
      if (ending) return;
      active = Date.now();
      if (!library.demo && active - last > 15000) {
        last = active;
        void touchVault()
          .then((ok) => {
            if (!ok) end();
          })
          .catch(end);
      }
    };
    const events = ["pointerdown", "keydown", "scroll", "pointermove"];
    events.forEach((name) => window.addEventListener(name, touch, true));
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 1000);
    return () => {
      events.forEach((name) => window.removeEventListener(name, touch, true));
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [open, library.demo]);
  const blocked = new Set(
    library.pins.filter((p) => !p.unlocked).map((p) => p.id),
  );
  const hidden = new Set(
    library.albums.filter((a) => blocked.has(a.id)).flatMap((a) => a.ids),
  );
  const store: Store = {
    vault,
    ...library,
    ...(library.demo && blocked.size
      ? {
          albums: library.albums.filter((a) => !blocked.has(a.id)),
          memories: library.memories.filter((m) => !hidden.has(m.id)),
          favourites: library.favourites.filter((id) => !hidden.has(id)),
        }
      : {}),
    refresh,
    saveMemory,
    renameMemory: (id, title) =>
      commit({ type: "renameMemory", id, title }, (p) => ({
        ...p,
        memories: p.memories.map((m) => (m.id === id ? { ...m, title } : m)),
      })),
    saveAlbum,
    saveFavourites,
    note,
    remove,
    toggle: (id) => saveFavourites([id], !library.favourites.includes(id)),
    deleteAlbum: (id) =>
      commit({ type: "deleteAlbum", id }, (p) => ({
        ...p,
        albums: p.albums.filter((a) => a.id !== id),
        pins: p.pins.filter((x) => x.id !== id),
      })),
    saveEntry: (entry) =>
      commit(
        {
          type: "entry",
          entry,
          create: !library.entries.some((x) => x.id === entry.id),
        },
        (p) => ({ ...p, entries: upsert(p.entries, entry) }),
      ),
    deleteEntry: (entry) =>
      commit({ type: "deleteEntry", kind: entry.kind, id: entry.id }, (p) => ({
        ...p,
        entries: p.entries.filter((x) => x.id !== entry.id),
      })),
    readLetter: (entry) =>
      commit({ type: "read", id: entry.id }, (p) => ({
        ...p,
        entries: upsert(p.entries, {
          ...entry,
          status: "read" as const,
          readAt: new Date().toISOString(),
        }),
      })),
    profile: ({ started, cover, ...person }) =>
      commit({ type: "profile", started, cover, ...person }, (p) => ({
        ...p,
        started,
        cover,
        user: { ...p.user, ...person },
      })),
  };
  return (
    <Context.Provider value={store}>
      <Fragment key={[...blocked].sort().join(",")}>{children}</Fragment>
      {removal && (
        <Confirm
          title="Remove from album"
          message={removal.message}
          close={() => answerRemoval(false)}
          confirm={() => answerRemoval(true)}
        />
      )}
      {busy && (
        <div className="saving label" role="status">
          Saving…
        </div>
      )}
      {error && (
        <Modal title="Collection notice" close={() => setError("")}>
          <p role="alert">{error}</p>
        </Modal>
      )}
    </Context.Provider>
  );
}
export function useLibrary() {
  const data = useContext(Context);
  if (!data) throw Error("Missing library provider");
  return data;
}
export function Couple() {
  const { user, partner } = useLibrary();
  return (
    <>
      {user.name} & {partner?.name ?? "Partner"}
    </>
  );
}
export function Mode() {
  return useLibrary().demo ? "Demo" : "Private";
}
