"use client";
import { inboxCount } from "@/server/services/actions";
import {
  useEffect,
  useEffectEvent,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useLibrary, Mode } from "../provider";
import { localDay } from "@/types/calendar";
import { dateLabel, type Memory } from "@/types/memory";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { MemoryLink } from "../memory-link";
import { Photo } from "../media";

const sections = [
  ["Timeline", "timeline"],
  ["Letters", "letters"],
  ["Journal", "journal"],
  ["Special dates", "special-dates"],
  ["On This Day", "on-this-day"],
  ["Vault", "vault"],
  ["Profiles", "settings"],
];
function watch(fn: () => void) {
  const timer = setInterval(fn, 30000);
  return () => clearInterval(timer);
}
export function useDay() {
  return useSyncExternalStore(
    watch,
    () => localDay(),
    () => new Date().toISOString().slice(0, 10),
  );
}
export function useMailbox() {
  const { demo, entries, user, refresh } = useLibrary();
  const check = useEffectEvent(async () => {
    if (document.hidden || document.querySelector("dialog[open]")) return;
    try {
      const count = await inboxCount();
      if (
        count !== null &&
        count !==
          entries.filter(
            (e) =>
              e.kind === "letters" &&
              e.authorId !== user.id &&
              e.status === "delivered",
          ).length
      )
        await refresh();
    } catch {
      /* Keep the current inbox until the next check. */
    }
  });
  useEffect(() => {
    if (demo) return;
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(onVisible, 30000);
    const initial = setTimeout(onVisible, 500);
    return () => {
      clearInterval(timer);
      clearTimeout(initial);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [demo]);
}
export function useStamp() {
  const { user } = useLibrary();
  return (date: string) => dateLabel(date, user.format);
}
export function StoryShell({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { user, partner } = useLibrary();
  return (
    <section className="folio">
      <div className="folio-head">
        <div>
          <Link className="label" href="/our-story">
            Our story
          </Link>{" "}
          <span className="label">
            {" "}
            / {user.name} & {partner?.name} · <Mode />
          </span>
          <h1>{title}</h1>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Contents() {
  return (
    <nav className="chapters" aria-label="Story chapters">
      {sections.map(([name, path]) => (
        <Link href={"/" + path} key={name}>
          {name}
          <ArrowUpRight size={16} />
        </Link>
      ))}
    </nav>
  );
}
export function Prints({ items }: { items: Memory[] }) {
  const stamp = useStamp();
  return (
    <div className="prints">
      {items.map((m) => (
        <MemoryLink key={m.id} item={m}>
          <Photo item={m} />
          <div>{m.title}</div>
          <time className="label">{stamp(m.date)}</time>
        </MemoryLink>
      ))}
    </div>
  );
}
export function usePast() {
  const { memories } = useLibrary(),
    today = useDay();
  const month = memories.filter(
    (m) =>
      m.date.slice(0, 4) < today.slice(0, 4) &&
      m.date.slice(5, 7) === today.slice(5, 7),
  );
  return {
    month,
    exact: month.filter((m) => m.date.slice(8) === today.slice(8)),
    today,
  };
}
