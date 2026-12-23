"use client";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import type { Memory } from "@/types/memory";
import { depart } from "@/museum/handoff";
export function MemoryLink({
  item,
  children,
  close,
  className,
}: {
  item: Memory;
  children: ReactNode;
  close?: () => void;
  className?: string;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  return (
    <Link
      ref={link}
      className={className}
      href={"/memory/" + item.id}
      onNavigate={() => {
        const node = link.current;
        const source =
          node?.querySelector("img") ??
          node?.closest(".tile,.viewer,.hero")?.querySelector("img");
        if (source?.complete && source.naturalWidth) {
          const box = source.getBoundingClientRect();
          // The fullscreen viewer uses contain, so exclude its letterbox.
          if (source.closest(".viewer-media")) {
            const scale = Math.min(
              box.width / source.naturalWidth,
              box.height / source.naturalHeight,
            );
            box.x += (box.width - source.naturalWidth * scale) / 2;
            box.y += (box.height - source.naturalHeight * scale) / 2;
            box.width = source.naturalWidth * scale;
            box.height = source.naturalHeight * scale;
          }
          if (box.bottom > 0 && box.top < innerHeight)
            depart(item, box, undefined, source);
        }
        close?.();
      }}
    >
      {children}
    </Link>
  );
}
