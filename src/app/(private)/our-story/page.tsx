"use client";
import { useLibrary, Mode } from "@/components/provider";
import Link from "next/link";
import { MemoryLink } from "@/components/memory-link";
import Image from "next/image";
import { MoveUpRight, Mail, BookOpen } from "lucide-react";
import {
  Contents,
  Prints,
  usePast,
  useStamp,
  useMailbox,
} from "@/components/story/shared";
import { occasions, days, countdown } from "@/types/calendar";

export default function Story() {
  useMailbox();
  const { user, partner, entries, cover, memories, started } = useLibrary();
  const { month, exact, today } = usePast(),
    stamp = useStamp();
  const featured =
    memories.find(
      (m) => m.id === cover && (!m.driveStatus || m.driveStatus === "ready"),
    ) ??
    memories.find(
      (m) =>
        !m.vault && !m.video && (!m.driveStatus || m.driveStatus === "ready"),
    );
  const next = occasions(entries, today, started).find((e) => e.next >= today);
  const recent = entries
    .filter((e) => e.kind === "journal_entries")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  const letters = entries.filter(
    (e) =>
      e.kind === "letters" &&
      e.authorId !== user.id &&
      e.status === "delivered",
  );
  return (
    <section className="folio story-home">
      <div className="story-spread">
        <div className="frontispiece">
          <div className="label">
            {user.name} & {partner?.name} · <Mode />
          </div>
          <h1>
            Our <em>Story</em>
          </h1>
          <div className="ornament" aria-hidden="true">
            <span>✧</span>
          </div>
          <Link
            className="elapsed"
            href={started ? "/special-dates" : "/settings"}
          >
            {started ? (
              <>
                <strong>{days(started, today).toLocaleString("en-US")}</strong>{" "}
                days together
                <small className="label">Since {stamp(started)}</small>
              </>
            ) : (
              "Set our starting date"
            )}
          </Link>
          <Link className="label story-cta" href="/timeline">
            Walk the timeline <MoveUpRight size={15} />
          </Link>
        </div>
        {featured ? (
          <MemoryLink className="story-cover" item={featured}>
            <Image
              unoptimized
              priority
              fill
              src={featured.image}
              alt={featured.title}
            />
            <div>
              <span className="label">Featured memory</span>
              <h2>{featured.title}</h2>
              <span>
                {[featured.location, stamp(featured.date)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <MoveUpRight size={28} />
          </MemoryLink>
        ) : (
          <Link className="story-cover blank-cover" href="/gallery">
            Add a photograph to your collection
          </Link>
        )}
      </div>
      <Contents />
      <div className="story-columns">
        <section>
          <Link className="label" href="/special-dates">
            Next occasion <MoveUpRight />
          </Link>
          {next ? (
            <>
              <h2>{next.title}</h2>
              <p>
                {stamp(next.next)} · {countdown(days(today, next.next))}
              </p>
            </>
          ) : (
            <Link href="/special-dates">Mark a date to look forward to</Link>
          )}
        </section>
        <section>
          <Link className="label" href="/letters">
            <Mail /> Letters · {letters.length} unread
          </Link>
          {letters.length ? (
            letters.slice(0, 3).map((l) => (
              <Link key={l.id} href="/letters">
                <h3>{l.title}</h3>
              </Link>
            ))
          ) : (
            <Link href="/letters">
              Your inbox is quiet. Write to {partner?.name}.
            </Link>
          )}
        </section>
        <section>
          <Link className="label" href="/journal">
            <BookOpen /> From the journal
          </Link>
          {recent.length ? (
            recent.map((e) => (
              <Link key={e.id} href={"/journal#entry-" + e.id}>
                <h3>{e.title}</h3>
                <time>{stamp(e.date)}</time>
              </Link>
            ))
          ) : (
            <Link href="/journal">Write your first entry</Link>
          )}
        </section>
      </div>
      <Link href="/on-this-day">
        <h2>
          On This Day <MoveUpRight className="inline" />
        </h2>
      </Link>
      {!exact.length && (
        <p>
          No photographs from this day in earlier years.{" "}
          {month.length
            ? "Look back at this month instead."
            : "Each new memory adds to your future anniversaries."}
        </p>
      )}
      <Prints items={(exact.length ? exact : month).slice(0, 3)} />
    </section>
  );
}
