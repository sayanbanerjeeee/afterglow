"use client";
import { useState, useEffect } from "react";
import type { Entry } from "@/types/library";
import { useLibrary } from "../provider";
import { Modal } from "../ui/dialog";
import { useMailbox, useStamp } from "./shared";
import { Mail, MailOpen } from "lucide-react";
import { localDay } from "@/types/calendar";
export function Letters({
  entries,
  tab,
  pick,
  edit,
  remove,
}: {
  entries: Entry[];
  tab: string;
  pick: (s: string) => void;
  edit: (e: Entry) => void;
  remove: (e: Entry) => void;
}) {
  useMailbox();
  const { user, partner, readLetter, refresh, demo } = useLibrary(),
    stamp = useStamp();
  const [reading, read] = useState(""),
    [now, update] = useState(() => Date.now());
  const current = entries.find((e) => e.id === reading);
  const inbox = entries.filter((e) => e.authorId !== user.id);
  const unread = inbox.filter((e) => e.status !== "read").length;
  const list =
    tab === "Inbox"
      ? inbox
      : entries.filter(
          (e) =>
            e.authorId === user.id &&
            (tab === "Drafts") === (e.status === "draft"),
        );
  useEffect(() => {
    const t = setInterval(() => update(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  function moment(s: string) {
    const d = new Date(s);
    return (
      stamp(localDay(d)) +
      " · " +
      d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    );
  }
  function status(e: Entry) {
    return e.readAt
      ? "Read " + moment(e.readAt)
      : e.delivery && Date.parse(e.delivery) > now
        ? "Scheduled " + moment(e.delivery)
        : e.status === "draft"
          ? "Draft"
          : e.authorId === user.id
            ? "Sent"
            : "Unread";
  }
  return (
    <>
      <div className="book-tools label">
        {["Inbox", "Sent", "Drafts"].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => pick(t)}>
            {t}
            {t === "Inbox" ? " (" + unread + ")" : ""}
          </button>
        ))}
        {!demo && <button onClick={() => void refresh()}>Check mail</button>}
      </div>
      {!list.length && (
        <p>
          {tab === "Inbox"
            ? "No letters waiting for you yet."
            : tab === "Drafts"
              ? "Unfinished letters will rest here."
              : "Letters you send will appear here."}
        </p>
      )}
      <div className="mail-stack">
        {list.map((e) => (
          <article className="paper envelope" key={e.id}>
            <button
              onClick={() => {
                if (e.status === "draft") edit(e);
                else {
                  read(e.id);
                  if (e.authorId !== user.id && e.status === "delivered")
                    void readLetter(e);
                }
              }}
            >
              <span className="seal">{e.readAt ? <MailOpen /> : <Mail />}</span>
              <span>
                <small className="label">
                  {e.authorId === user.id
                    ? "To " + partner?.name
                    : "From " + partner?.name}{" "}
                  · {stamp(e.date)}
                </small>
                <strong>{e.title}</strong>
                <span className="label" suppressHydrationWarning>
                  {status(e)}
                </span>
              </span>
            </button>
            {e.status === "draft" && (
              <button className="label" onClick={() => remove(e)}>
                Delete
              </button>
            )}
          </article>
        ))}
      </div>
      {current && (
        <Modal
          title={
            current.authorId === user.id
              ? "To " + partner?.name
              : "From " + partner?.name
          }
          close={() => read("")}
        >
          <div className="letter-paper">
            <time className="label">{stamp(current.date)}</time>
            <h2>{current.title}</h2>
            <div className="whitespace-pre-wrap">{current.body}</div>
            <p className="label mt-10">{status(current)}</p>
          </div>
        </Modal>
      )}
    </>
  );
}
