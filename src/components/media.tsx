"use client";
import {usePhotoMusic} from "./music";
import Image from "next/image";
import Link from "next/link";
import { MemoryLink } from "./memory-link";
import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Heart, Maximize2, Play, X } from "lucide-react";
import { Mode, useLibrary } from "./provider";
import { type Memory, dateLabel, displayTitle, timeLabel } from "@/types/memory";

export function Favourite({ item }: { item: Memory }) {
  const { favourites, toggle } = useLibrary();
  const saved = favourites.includes(item.id);
  return (
    <button
      className="fav"
      aria-label={
        (saved ? "Remove from favourites: " : "Favourite: ") + item.title
      }
      aria-pressed={saved}
      onClick={() => toggle(item.id)}
    >
      <Heart size={20} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
export function Photo({ item }: { item: Memory }) {
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <span
      className="photo"
      aria-busy={!loaded && !error}
      data-loaded={loaded || undefined}
      style={{ aspectRatio: item.ratio }}
    >
      {error ? (
        <span role="status">
          {item.driveStatus && item.driveStatus !== "ready"
            ? item.driveStatus
            : "Preview unavailable"}
        </span>
      ) : (
        <Image
          src={item.thumbnail || item.image}
          loading="lazy"
          decoding="async"
          alt={displayTitle(item) || "Memory from " + item.date}
          unoptimized
          fill
          onLoad={() => setLoaded(true)}
          onError={() => setError(true)}
        />
      )}
      {(item.video || item.isVideo) && (
        <span className="film label">
          <Play size={13} fill="currentColor" /> Video
        </span>
      )}
    </span>
  );
}
export function Media({ item }: { item: Memory }) {
  const [error, setError] = useState(false);
  if (error)
    return (
      <p role="alert">
        {item.driveStatus ? (
          <Link href="/settings/drive">
            Media unavailable. Check Drive access and sync status.
          </Link>
        ) : (
          "This media couldn’t be played. Try downloading the original."
        )}
      </p>
    );
  return item.video ? (
    <video
      controls
      playsInline
      preload="metadata"
      poster={item.image}
      src={item.video}
      aria-label={item.title}
      onError={() => setError(true)}
    />
  ) : (
    <Image
      priority
      unoptimized
      width={1000}
      height={Math.round(1000 / item.ratio)}
      src={item.image}
      alt={displayTitle(item) || "Memory from " + item.date}
      onError={() => setError(true)}
    />
  );
}
export function Viewer({
  items,
  initial,
  close,
}: {
  items: Memory[];
  initial: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      items.findIndex((m) => m.id === initial),
    ),
  );
  const item = items[index];
  usePhotoMusic(item, items, index);
  const { user } = useLibrary();
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  function step(n: number) {
    setIndex((i) => (i + n + items.length) % items.length);
  }
  return (
    <dialog
      ref={ref}
      aria-label="Fullscreen viewer"
      className="viewer"
      onCancel={close}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLVideoElement) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          step(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <div className="viewer-top">
        <span className="label">
          {index + 1} / {items.length}
        </span>
        <button onClick={close} aria-label="Close viewer">
          <X />
        </button>
      </div>
      <div className="viewer-media" key={item.id}>
        <Media key={item.id} item={item} />
      </div>
      <div className="viewer-bottom" aria-live="polite">
        <button
          disabled={items.length === 1}
          aria-label="Previous memory"
          onClick={() => step(-1)}
        >
          <ArrowLeft />
        </button>
        <MemoryLink item={item} close={close}>
          {displayTitle(item)}
          <small className="label block">
            {dateLabel(item.date, user.format)} · Open memory
          </small>
        </MemoryLink>
        <button
          disabled={items.length === 1}
          aria-label="Next memory"
          onClick={() => step(1)}
        >
          <ArrowRight />
        </button>
      </div>
    </dialog>
  );
}
export function Tile({
  item,
  dated,
  preview,
  select,
  selected,
}: {
  item: Memory;
  preview: (id: string) => void;
  select?: (id: string) => void;
  selected?: boolean;
  dated?: boolean;
}) {
  const { user } = useLibrary();
  return (
    <article className="tile">
      {select ? (
        <button
          className="choose"
          aria-pressed={selected}
          onClick={() => select(item.id)}
        >
          <Photo item={item} />
          <span>{selected ? "Selected" : "Select"}</span>
        </button>
      ) : (
        <>
          <MemoryLink item={item}>
            <Photo item={item} />
          </MemoryLink>
          <button
            className="expand-media"
            aria-label={"Fullscreen: " + item.title}
            onClick={() => preview(item.id)}
          >
            <Maximize2 size={17} />
          </button>
        </>
      )}
      <div className="tile-info">
        <div>
          {displayTitle(item) && (select ? (
            <button onClick={() => select(item.id)}>{item.title}</button>
          ) : (
            <MemoryLink item={item}>{item.title}</MemoryLink>
          ))}
          <time
            className="label"
            dateTime={item.date + (item.time ? "T" + item.time : "")}
          >
            {dated ? timeLabel(item) : dateLabel(item.date, user.format)}
          </time>
        </div>
        {!select && <Favourite item={item} />}
      </div>
    </article>
  );
}
export function SavedList({ close }: { close: () => void }) {
  const { memories, favourites, user } = useLibrary();
  return (
    <>
      <span className="label">
        {favourites.length} saved · <Mode />
      </span>
      <div className="saved-list">
        {favourites.map((id) => {
          const m = memories.find((x) => x.id === id);
          return (
            m && (
              <div key={id}>
                <MemoryLink item={m} close={close}>
                  <Photo item={m} />
                  <span>
                    {displayTitle(m)}
                    <time className="label">
                      {dateLabel(m.date, user.format)}
                    </time>
                  </span>
                </MemoryLink>
                <Favourite item={m} />
              </div>
            )
          );
        })}
      </div>
      {!favourites.length && (
        <p>Use the heart beside a memory to save it here.</p>
      )}
      <Link className="action mt-6" onClick={close} href="/favourites">
        View favourites <ArrowRight size={17} />
      </Link>
    </>
  );
}
