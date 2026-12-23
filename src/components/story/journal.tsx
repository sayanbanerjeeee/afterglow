"use client";
import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLibrary } from "../provider";
import type { Entry } from "@/types/library";
import { Prints, useStamp, useDay } from "./shared";
import { Prose } from "./editor";
import { localDay } from "@/types/calendar";

export function Journal({
  entries,
  actions,
  create,
}: {
  entries: Entry[];
  actions: (e: Entry) => ReactNode;
  create: (day: string) => void;
}) {
  const today = useDay(),
    stamp = useStamp(),
    { user, partner, memories } = useLibrary();
  const [query, search] = useState(""),
    [calendar, show] = useState(false),
    [month, set] = useState(today.slice(0, 7)),
    [date, pick] = useState("");
  const [year, num] = month.split("-").map(Number);
  const start = new Date(year, num - 1, 1);
  function shift(n: number) {
    set(localDay(new Date(year, num - 1 + n, 1)).slice(0, 7));
    pick("");
  }
  const by = (e: Entry) => (e.authorId === user.id ? user.name : partner?.name);
  const list = entries.filter(
    (e) =>
      (!calendar || e.date.startsWith(date || month)) &&
      [e.title, e.body, e.mood, by(e)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="book-tools">
        <input
          type="search"
          aria-label="Search journal"
          placeholder="Search these pages…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <button className="label" onClick={() => show(!calendar)}>
          {calendar ? "All entries" : "Calendar"}
        </button>
      </div>
      {calendar && (
        <section className="calendar">
          <div>
            <button aria-label="Previous month" onClick={() => shift(-1)}>
              <ChevronLeft />
            </button>
            <button onClick={() => pick("")}>
              {start.toLocaleDateString("en", {
                month: "long",
                year: "numeric",
              })}
            </button>
            <button aria-label="Next month" onClick={() => shift(1)}>
              <ChevronRight />
            </button>
          </div>
          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((x) => (
            <span className="label" key={x}>
              {x}
            </span>
          ))}
          {Array.from({ length: new Date(year, num, 0).getDate() }, (_, i) => {
            const d = month + "-" + String(i + 1).padStart(2, "0");
            return (
              <button
                style={
                  i === 0
                    ? { gridColumn: ((start.getDay() + 6) % 7) + 1 }
                    : undefined
                }
                className={entries.some((e) => e.date === d) ? "marked" : ""}
                key={d}
                aria-label={stamp(d)}
                aria-pressed={date === d}
                onClick={() => pick(date === d ? "" : d)}
              >
                {i + 1}
              </button>
            );
          })}
          {date && (
            <button
              className="label col-span-full mt-3"
              onClick={() => create(date)}
            >
              Write for {stamp(date)}
            </button>
          )}
        </section>
      )}
      {!list.length && (
        <p>
          {query || calendar
            ? "No pages match this selection."
            : "Begin the notebook with a moment from today."}
        </p>
      )}
      {list.map((e) => (
        <article id={"entry-" + e.id} className="notebook paper" key={e.id}>
          <div className="label">
            {stamp(e.date)} · {by(e)} {e.mood && " · " + e.mood}
          </div>
          <h2>{e.title}</h2>
          <Prose body={e.body} />
          <Prints
            items={memories.filter((m) => e.attachments?.includes(m.id))}
          />
          {actions(e)}
        </article>
      ))}
    </>
  );
}
