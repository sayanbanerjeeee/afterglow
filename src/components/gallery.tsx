"use client";
import Link from "next/link";
import { useMemo, useRef, useLayoutEffect, useState } from "react";
import {
  CheckSquare,
  SlidersHorizontal,
  Search,
  ArrowDownUp,
  Heart,
  FolderPlus,
} from "lucide-react";
import { Couple, Mode, useLibrary } from "./provider";
import { Tile, Viewer } from "./media";
import ViewToggle from "./ui/view-toggle";
import { Drawer } from "./ui/dialog";
import {
  matches,
  byCapture,
  dateLabel,
  type Album,
  type Memory,
} from "@/types/memory";
import { AlbumPicker } from "./membership";
const defaults = {
  query: "",
  from: "",
  to: "",
  album: "",
  saved: false,
  kind: "All",
};
function Masonry({
  items,
  dated,
  select,
  chosen,
  preview,
}: {
  items: Memory[];
  dated?: boolean;
  select?: (id: string) => void;
  chosen: string[];
  preview: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = ref.current!;
    const children = Array.from(container.children) as HTMLElement[];
    // Span small grid tracks to preserve chronological DOM and keyboard order.
    function resize(el: HTMLElement, height: number) {
      const span = "span " + Math.ceil((height + 24) / 4);
      if (el.style.gridRowEnd !== span) el.style.gridRowEnd = span;
    }
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries)
        resize(entry.target as HTMLElement, entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height);
    });
    container.dataset.measured = "true";
    const heights = children.map((el) => el.getBoundingClientRect().height);
    children.forEach((el, i) => {
      resize(el, heights[i]);
      observer.observe(el);
    });
    return () => observer.disconnect();
  }, [items]);
  return (
    <div ref={ref} className="masonry">
      {items.map((item) => (
        <Tile
          key={item.id}
          item={item}
          dated={dated}
          select={select}
          selected={chosen.includes(item.id)}
          preview={preview}
        />
      ))}
    </div>
  );
}
export default function Gallery({
  view = "Gallery",
  album,
  museumPhotos,
}: {
  view?: string;
  album?: Album;
  museumPhotos?: Memory[];
}) {
  const {
    memories: library,
    albums,
    favourites,
    saveFavourites,
    saveAlbum,
    user,
  } = useLibrary();
  const memories = museumPhotos ?? library;
  const [filters, setFilters] = useState(defaults);
  const [ascending, sort] = useState(false);
  const [choosing, choose] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [dialog, setDialog] = useState<"filters" | "album" | null>(null);
  const [viewer, setViewer] = useState<Memory[] | null>(null);
  const [initial, setInitial] = useState("");
  const [notice, setNotice] = useState("");
  const saved = view === "Favourites";
  const simple = view === "Selected memories" || view === "Timeline";
  const scope = album?.id || filters.album;
  const items = useMemo(() => {
    const ids = scope ? new Set(albums.find((a) => a.id === scope)?.ids) : null;
    const liked = saved || filters.saved ? new Set(favourites) : null;
    return memories
      .filter(
        (m) =>
          (!ids || ids.has(m.id)) &&
          (!liked || liked.has(m.id)) &&
          (!filters.from || m.date >= filters.from) &&
          (!filters.to || m.date <= filters.to) &&
          (filters.kind === "All" ||
            (filters.kind === "Videos") === !!(m.video || m.isVideo)) &&
          matches(m, filters.query),
      )
      .sort((a, b) => (ascending ? 1 : -1) * byCapture(a, b));
  }, [scope, albums, saved, filters, favourites, memories, ascending]);
  const groups = useMemo(
    () =>
      view === "Gallery" && !album
        ? Array.from(Map.groupBy(items, (m) => m.date))
        : [["", items] as const],
    [items, view, album],
  );
  const filtered = !!(
    filters.query ||
    filters.from ||
    filters.to ||
    filters.album ||
    filters.saved ||
    filters.kind !== "All"
  );
  function change(patch: Partial<typeof defaults>) {
    setFilters({ ...filters, ...patch });
    setChosen([]);
    setNotice("");
  }
  function select(id: string) {
    setChosen((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );
  }
  function done(text: string) {
    setNotice(text);
    setChosen([]);
    choose(false);
    setDialog(null);
  }
  const allSaved = chosen.every((id) => favourites.includes(id));
  return (
    <section
      className={
        "archive " +
        (album ? "in-album" : view === "Timeline" ? "chronology" : "")
      }
    >
      {!album && view !== "Timeline" && (
        <div className="archive-header">
          <div>
            <span className="label">
              <Couple /> · <Mode />
            </span>
            <h1 className="heading">
              {view} <sup>{items.length}</sup>
            </h1>
          </div>
          {view === "Gallery" && <ViewToggle view="Gallery" />}
        </div>
      )}
      {!simple && (
        <>
          <div className="library-bar label">
            {!museumPhotos && (
              <div className="types">
                {["All", "Photos", "Videos"].map((k) => (
                  <button
                    key={k}
                    aria-pressed={filters.kind === k}
                    onClick={() => change({ kind: k })}
                  >
                    {k}
                  </button>
                ))}
              </div>
            )}
            <label className="search-field">
              <Search size={18} />
              <input
                type="search"
                placeholder="Search memories"
                aria-label="Search collection"
                value={filters.query}
                onChange={(e) => change({ query: e.target.value })}
              />
            </label>
            <button onClick={() => setDialog("filters")}>
              <SlidersHorizontal />
              Filters
              {(filters.from || filters.to || filters.saved || filters.album) &&
                " •"}
            </button>
            <button onClick={() => sort(!ascending)}>
              <ArrowDownUp />
              {ascending ? "Oldest" : "Newest"}
            </button>
            <button
              aria-pressed={choosing}
              onClick={() => {
                choose(!choosing);
                setChosen([]);
                setNotice("");
              }}
            >
              <CheckSquare />
              {choosing ? "Cancel" : "Select"}
            </button>
          </div>
          {filtered && (
            <div className="result-line label">
              {items.length} {items.length === 1 ? "result" : "results"}{" "}
              <button onClick={() => change(defaults)}>Clear filters</button>
            </div>
          )}
          {choosing && (
            <div className="batch label">
              <span>{chosen.length} selected</span>
              <button
                onClick={() =>
                  setChosen(
                    chosen.length === items.length
                      ? []
                      : items.map((m) => m.id),
                  )
                }
              >
                {chosen.length === items.length
                  ? "Clear selection"
                  : "Select all"}
              </button>
              <button
                disabled={!chosen.length}
                onClick={async () => {
                  if (await saveFavourites(chosen, !allSaved))
                    done(
                      allSaved
                        ? "Removed from favourites"
                        : "Saved to favourites",
                    );
                }}
              >
                <Heart size={16} />
                {allSaved && chosen.length ? "Unfavourite" : "Favourite"}
              </button>
              <button
                disabled={!chosen.length}
                onClick={() => setDialog("album")}
              >
                <FolderPlus size={17} />
                Add to album
              </button>
              {album && (
                <button
                  disabled={!chosen.length}
                  onClick={async () => {
                    if (
                      await saveAlbum({
                        ...album,
                        ids: album.ids.filter((id) => !chosen.includes(id)),
                      })
                    )
                      done("Removed from this album");
                  }}
                >
                  Remove from album
                </button>
              )}
            </div>
          )}
          {notice && (
            <p role="status" className="mb-5">
              {notice}
            </p>
          )}
        </>
      )}
      {items.length ? (
        groups.map(([date, group]) => (
          <section key={date} className={date ? "gallery-day" : undefined}>
            {date && (
              <h2>
                <time dateTime={date}>{dateLabel(date, user.format)}</time>
              </h2>
            )}
            <Masonry
              items={group}
              dated={!!date}
              chosen={chosen}
              select={choosing ? select : undefined}
              preview={(id) => {
                setInitial(id);
                setViewer(items);
              }}
            />
          </section>
        ))
      ) : (
        <div className="empty" role="status">
          <p>
            {filtered
              ? "No memories match these filters."
              : saved
                ? "Your favourite memories will appear here."
                : "No memories here yet."}
          </p>
          {filtered ? (
            <button onClick={() => change(defaults)}>Reset filters</button>
          ) : saved || album ? (
            <Link href="/gallery">Browse gallery</Link>
          ) : (
            <Link href="/settings/drive">Open storage settings</Link>
          )}
        </div>
      )}
      {viewer && (
        <Viewer
          items={viewer}
          initial={initial}
          close={() => setViewer(null)}
        />
      )}
      {dialog === "album" && (
        <AlbumPicker
          ids={chosen}
          close={() => setDialog(null)}
          done={() => done("Album saved")}
        />
      )}
      {dialog === "filters" && (
        <Drawer title="Filters" close={() => setDialog(null)}>
          <div className="editor">
            <label>
              From
              <input
                type="date"
                value={filters.from}
                max={filters.to}
                onChange={(e) => change({ from: e.target.value })}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                value={filters.to}
                min={filters.from}
                onChange={(e) => change({ to: e.target.value })}
              />
            </label>
            {!album && (
              <label>
                Album
                <select
                  aria-label="Album"
                  value={filters.album}
                  onChange={(e) => change({ album: e.target.value })}
                >
                  <option value="">All albums</option>
                  {albums.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!saved && (
              <label>
                <input
                  type="checkbox"
                  checked={filters.saved}
                  onChange={(e) => change({ saved: e.target.checked })}
                />{" "}
                Favourites only
              </label>
            )}
            <button className="action" onClick={() => setDialog(null)}>
              Show {items.length} {items.length === 1 ? "memory" : "memories"}
            </button>
            <button onClick={() => change(defaults)}>Reset filters</button>
          </div>
        </Drawer>
      )}
    </section>
  );
}
