"use client";
import { useRef, useState } from "react";
import dynamic from "next/dynamic";
const Markdown = dynamic(() => import("react-markdown"), {
  loading: () => <p role="status">Opening page…</p>,
});
import { Bold, Italic, Quote, Heading2, List } from "lucide-react";
import { Modal } from "../ui/dialog";
import { useLibrary } from "../provider";
import type { Entry } from "@/types/library";
import { Photo } from "../media";
export function Prose({ body }: { body: string }) {
  return (
    <div className="writing">
      <Markdown
        allowedElements={[
          "h1",
          "h2",
          "h3",
          "strong",
          "em",
          "p",
          "ul",
          "ol",
          "li",
          "blockquote",
          "br",
          "code",
          "hr",
        ]}
        unwrapDisallowed
      >
        {body}
      </Markdown>
    </div>
  );
}
function Notebook({ entry }: { entry: Entry }) {
  const { memories } = useLibrary();
  const area = useRef<HTMLTextAreaElement>(null);
  const [body, set] = useState(entry.body),
    [preview, show] = useState(false);
  function mark(prefix: string, suffix = "") {
    const el = area.current!;
    const start = el.selectionStart,
      end = el.selectionEnd,
      word = body.slice(start, end) || "Text";
    const lead =
      (!suffix && start && body[start - 1] !== "\n" ? "\n" : "") + prefix;
    set(body.slice(0, start) + lead + word + suffix + body.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(
        start + lead.length,
        start + lead.length + word.length,
      );
    });
  }
  return (
    <>
      <label>
        Mood
        <select name="mood" defaultValue={entry.mood}>
          <option value="">No mood</option>
          {[
            "Happy",
            "Grateful",
            "Hopeful",
            "Peaceful",
            "Nostalgic",
            "Tender",
            "Sad",
            "Anxious",
            "Tired",
          ].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <div className="ink-tools">
        {!preview && (
          <>
            <button
              type="button"
              aria-label="Bold"
              onClick={() => mark("**", "**")}
            >
              <Bold />
            </button>
            <button
              type="button"
              aria-label="Italic"
              onClick={() => mark("*", "*")}
            >
              <Italic />
            </button>
            <button
              type="button"
              aria-label="Heading"
              onClick={() => mark("## ")}
            >
              <Heading2 />
            </button>
            <button type="button" aria-label="Quote" onClick={() => mark("> ")}>
              <Quote />
            </button>
            <button type="button" aria-label="List" onClick={() => mark("- ")}>
              <List />
            </button>
          </>
        )}
        <button className="label" type="button" onClick={() => show(!preview)}>
          {preview ? "Write" : "Preview"}
        </button>
      </div>
      {preview ? (
        <Prose body={body || "Your page is blank."} />
      ) : (
        <textarea
          ref={area}
          name="body"
          aria-label="Journal entry"
          rows={8}
          required
          maxLength={20000}
          value={body}
          onChange={(e) => set(e.target.value)}
          placeholder="What would you like to remember?"
        />
      )}
      {preview && <input type="hidden" name="body" value={body} />}
      <details>
        <summary>Attach memories · up to 24</summary>
        <div className="album-picker">
          {memories.map((m) => (
            <label key={m.id}>
              <input
                type="checkbox"
                name="photos"
                value={m.id}
                defaultChecked={entry.attachments?.includes(m.id)}
              />
              <Photo item={m} />
              {m.title}
            </label>
          ))}
          {!memories.length && "Your collection is empty."}
        </div>
      </details>
    </>
  );
}
export function Editor({
  entry,
  close,
  saved,
}: {
  entry: Entry;
  close: () => void;
  saved: (entry: Entry) => void;
}) {
  const { saveEntry, partner } = useLibrary();
  const letter = entry.kind === "letters",
    journal = entry.kind === "journal_entries",
    special = entry.kind === "special_dates";
  const [warning, warn] = useState(""),
    [category, choose] = useState(entry.category || "Milestone");
  return (
    <Modal
      title={
        letter
          ? "To " + partner?.name
          : journal
            ? "Journal entry"
            : special
              ? "Special date"
              : "Timeline event"
      }
      close={close}
    >
      <form
        className="editor paper-editor"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            value = (key: string) => String(f.get(key) || "").trim();
          const send =
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
            "send";
          const scheduled = value("schedule");
          if (send && scheduled && Date.parse(scheduled) <= Date.now())
            return warn(
              "Choose a future delivery time or clear it to send now.",
            );
          if (!value("title") || ((journal || letter) && !value("body")))
            return warn("Please fill in the title and text.");
          if (f.getAll("photos").length > 24)
            return warn("Choose up to 24 memories.");
          const next: Entry = {
            ...entry,
            title: value("title"),
            body: value("body"),
            date: value("date"),
            ...(letter
              ? {
                  status: send ? "delivered" : "draft",
                  delivery: send
                    ? new Date(scheduled || Date.now()).toISOString()
                    : undefined,
                }
              : journal
                ? {
                    mood: value("mood"),
                    attachments: f.getAll("photos").map(String),
                  }
                : special
                  ? {
                      category,
                      yearly:
                        category === "Birthday" ||
                        category === "Anniversary" ||
                        f.has("yearly"),
                    }
                  : {}),
          };
          if (await saveEntry(next)) {
            close();
            saved(next);
          }
        }}
      >
        <label>
          Title
          <input
            name="title"
            required
            maxLength={150}
            defaultValue={entry.title}
          />
        </label>
        <label>
          Date
          <input type="date" name="date" defaultValue={entry.date} required />
        </label>
        {special && (
          <>
            <label>
              Occasion
              <select
                name="category"
                value={category}
                onChange={(e) => choose(e.target.value)}
              >
                {["Milestone", "Birthday", "Anniversary", "Other"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {["Birthday", "Anniversary"].includes(category) ? (
              <p>Repeats yearly</p>
            ) : (
              <label>
                <input
                  type="checkbox"
                  name="yearly"
                  defaultChecked={entry.yearly}
                />{" "}
                Repeat yearly
              </label>
            )}
          </>
        )}
        {journal ? (
          <Notebook entry={entry} />
        ) : (
          <label>
            {letter ? "Letter" : "Details"}
            <textarea
              required={letter}
              name="body"
              rows={letter ? 8 : 4}
              defaultValue={entry.body}
              maxLength={20000}
            />
          </label>
        )}
        {letter && (
          <label>
            Deliver later · optional, local time
            <input type="datetime-local" name="schedule" />
          </label>
        )}
        {warning && <p role="alert">{warning}</p>}
        <button className="action">{letter ? "Save draft" : "Save"}</button>
        {letter && <button value="send">Send to {partner?.name}</button>}
      </form>
    </Modal>
  );
}
