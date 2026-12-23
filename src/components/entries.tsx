"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { MemoryLink } from "./memory-link";
import { ArrowUpRight, ArrowUp, ArrowDown, Plus } from "lucide-react";
import { useLibrary } from "./provider";
import { Confirm } from "./ui/confirm";
import type { Entry, Kind } from "@/types/library";
import { dateLabel } from "@/types/memory";
import { days, countdown, occasions } from "@/types/calendar";
import { StoryShell, useDay, useStamp } from "./story/shared";
import { Editor } from "./story/editor";
import { Letters } from "./story/letters";
import { Journal } from "./story/journal";
import { Photo } from "./media";
const names = {
  letters: ["Love letters", "letter"],
  journal_entries: ["Journal", "entry"],
  timeline_events: ["Timeline", "event"],
  special_dates: ["Special dates", "date"],
};
type Actions = (e: Entry) => ReactNode;
function Timeline({ actions }: { actions: Actions }) {
  const { entries, started, memories, user } = useLibrary();
  const [reverse, flip] = useState(false);
  const list: {
    id: string;
    title?: string;
    date: string;
    kind?: string;
    body: ReactNode;
  }[] = memories.map((m) => ({
    id: m.id,
    date: m.date,
    body: (
      <MemoryLink item={m}>
        <Photo item={m} />
      </MemoryLink>
    ),
  }));
  if (started)
    list.push({
      id: "start",
      title: "Our story begins",
      date: started,
      kind: "Milestone",
      body: (
        <Link href="/settings">
          Our profiles <ArrowUpRight className="inline" size={17} />
        </Link>
      ),
    });
  for (const e of entries)
    if (e.kind !== "letters") {
      const journal = e.kind === "journal_entries";
      list.push({
        id: e.id,
        date: e.date,
        title: e.title,
        kind: journal ? "Journal" : e.category || "Our event",
        body: journal ? (
          <Link href={"/journal#entry-" + e.id}>
            Read the page <ArrowUpRight className="inline" size={17} />
          </Link>
        ) : (
          <>
            <p className="whitespace-pre-wrap">{e.body}</p>
            {e.kind === "timeline_events" ? (
              actions(e)
            ) : (
              <Link className="label" href="/special-dates">
                Special dates <ArrowUpRight className="inline" size={17} />
              </Link>
            )}
          </>
        ),
      });
    }
  list.sort((a, b) => a.date.localeCompare(b.date) * (reverse ? -1 : 1));
  return (
    <>
      {list.length ? (
        <button className="label" onClick={() => flip(!reverse)}>
          {reverse ? (
            <>
              Newest first <ArrowDown size={15} />
            </>
          ) : (
            <>
              Oldest first <ArrowUp size={15} />
            </>
          )}
        </button>
      ) : (
        <p>
          Add your first event or set the beginning of your story in Settings.
        </p>
      )}
      <div className="chronicle">
        {list.map((x) => (
          <article key={(x.kind ?? "media") + x.id}>
            {x.kind && <div className="label">{x.kind}</div>}
            <time dateTime={x.date}>{dateLabel(x.date, user.format)}</time>
            {x.title && <h2>{x.title}</h2>}
            {x.body}
          </article>
        ))}
      </div>
    </>
  );
}
function Dates({ actions }: { actions: Actions }) {
  const { entries, started } = useLibrary(),
    today = useDay(),
    stamp = useStamp();
  const list = occasions(entries, today, started);
  const anniversary = list.find((x) => x.id === "anniversary");
  return (
    <>
      <div className="together paper">
        {started && anniversary ? (
          <>
            <h2>
              {days(started, today).toLocaleString("en-US")} days together
            </h2>
            <p>
              Since {stamp(started)} · Anniversary{" "}
              {countdown(days(today, anniversary.next)).toLowerCase()}
            </p>
          </>
        ) : (
          <p>
            Choose the date your story began to see your anniversary countdown.
          </p>
        )}
        <Link className="label underline" href="/settings">
          {started ? "Edit" : "Set"} relationship start date
        </Link>
      </div>
      {["Upcoming", "Past dates"].map((title, i) => {
        const group = list.filter((d) => d.next < today === !!i);
        if (i) group.reverse();
        return !i || group.length ? (
          <section key={title} className="occasions">
            <h2>{title}</h2>
            {group.length ? (
              group.map((e) => (
                <article key={e.id}>
                  <time>{stamp(e.next)}</time>
                  <div>
                    <div className="label">
                      {e.category}
                      {e.yearly && " · Yearly since " + stamp(e.date)}
                    </div>
                    <h3>{e.title}</h3>
                    <p>{e.body}</p>
                    {actions(e)}
                  </div>
                  {!i && <em>{countdown(days(today, e.next))}</em>}
                </article>
              ))
            ) : (
              <p>Add a birthday or a milestone to count down to.</p>
            )}
          </section>
        ) : null;
      })}
    </>
  );
}
export default function Entries({ kind }: { kind: Kind }) {
  const { entries, user, partner, deleteEntry } = useLibrary();
  const [editor, edit] = useState<Entry | null>(null),
    [deleting, ask] = useState<Entry | null>(null),
    [tab, pick] = useState("Inbox");
  const [title, noun] = names[kind],
    today = useDay();
  function create(date: string) {
    edit({
      id: crypto.randomUUID(),
      title: "",
      body: "",
      date,
      authorId: user.id,
      kind,
    });
  }
  const list = entries
    .filter((x) => x.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date));
  const actions = (e: Entry) =>
    e.authorId === user.id ? (
      <div className="flex gap-6 mt-4 label">
        <button onClick={() => edit(e)}>Edit</button>
        <button onClick={() => ask(e)}>Delete</button>
      </div>
    ) : null;
  return (
    <StoryShell
      title={title}
      action={
        <button
          className="action"
          disabled={kind === "letters" && !partner}
          onClick={() => create(today)}
        >
          <Plus size={16} />
          New {noun}
        </button>
      }
    >
      {kind === "timeline_events" ? (
        <Timeline actions={actions} />
      ) : kind === "letters" ? (
        <Letters
          tab={tab}
          pick={pick}
          edit={edit}
          entries={list}
          remove={ask}
        />
      ) : kind === "special_dates" ? (
        <Dates actions={actions} />
      ) : (
        <Journal entries={list} actions={actions} create={create} />
      )}
      {editor && (
        <Editor
          entry={editor}
          close={() => edit(null)}
          saved={(e) => {
            if (kind === "letters")
              pick(e.status === "draft" ? "Drafts" : "Sent");
          }}
        />
      )}
      {deleting && (
        <Confirm
          title={"Delete " + noun}
          message={deleting.title}
          close={() => ask(null)}
          confirm={async () => {
            if (await deleteEntry(deleting)) ask(null);
          }}
        />
      )}
    </StoryShell>
  );
}
