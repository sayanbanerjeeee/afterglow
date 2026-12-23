"use client";
import { useLibrary } from "@/components/provider";
import { StoryShell, Prints } from "@/components/story/shared";
import { Modal } from "@/components/ui/dialog";
import { ArrowUpRight, LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
const names = {
  unlock: "Unlock album",
  protect: "Set PIN",
  remove: "Remove PIN",
};
export default function Vault() {
  const { pins, albums, memories, demo, vault } = useLibrary();
  const [panel, set] = useState<{
    op: keyof typeof names;
    id: string;
    title: string;
  } | null>(null);
  const [error, warn] = useState("");
  const close = () => {
    set(null);
    warn("");
  };
  const loose = memories.filter(
    (m) =>
      m.vault &&
      !albums.some(
        (a) => pins.some((p) => p.id === a.id) && a.ids.includes(m.id),
      ),
  );
  return (
    <StoryShell
      title="Private vault"
      action={
        pins.some((p) => p.unlocked) && (
          <button className="action" onClick={() => vault("lock")}>
            Lock all
          </button>
        )
      }
    >
      <div className="max-w-2xl">
        <p>
          Protect a shared album with a PIN. Its memories stay hidden throughout
          Afterglow until you unlock it. Albums lock after five minutes of
          inactivity.
        </p>
        <p className="mt-4">
          A PIN controls access inside Afterglow. It does not encrypt files or
          change Google Drive permissions. Album titles remain visible.
        </p>
        {demo && (
          <p className="mt-4">
            Demo only. PINs are simulated in this tab. Use a fictional PIN.
          </p>
        )}
      </div>
      <section className="occasions">
        <h2>Protected albums</h2>
        {pins.length ? (
          pins.map((p) => (
            <article key={p.id}>
              {p.unlocked ? <LockKeyholeOpen /> : <LockKeyhole />}
              <h3>{p.title}</h3>
              <div className="flex flex-wrap gap-5 label">
                {p.unlocked ? (
                  <Link href={"/albums/" + p.id}>
                    Open album <ArrowUpRight className="inline" size={16} />
                  </Link>
                ) : (
                  <button onClick={() => set({ ...p, op: "unlock" })}>
                    Unlock
                  </button>
                )}
                <button onClick={() => set({ ...p, op: "remove" })}>
                  Remove PIN
                </button>
              </div>
            </article>
          ))
        ) : (
          <p>No PINs set yet.</p>
        )}
        <h2>Other albums</h2>
        {albums
          .filter((a) => !pins.some((p) => p.id === a.id))
          .map((a) => (
            <article key={a.id}>
              <LockKeyholeOpen />
              <Link href={"/albums/" + a.id}>{a.title}</Link>
              <button
                className="label"
                onClick={() => set({ ...a, op: "protect" })}
              >
                Set PIN
              </button>
            </article>
          ))}
        <Link className="underline block mt-6" href="/albums">
          Create or edit albums
        </Link>
      </section>
      {loose.length > 0 && (
        <>
          <h2>Marked memories</h2>
          <p>
            These items have no PIN. Add them to a protected album to restrict
            access.
          </p>
          <Prints items={loose} />
        </>
      )}
      {panel && (
        <Modal title={names[panel.op]} close={close}>
          <form
            className="editor"
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget),
                code = String(data.get("code"));
              if (panel.op === "protect" && code !== data.get("confirm"))
                return warn("The PINs do not match.");
              if (await vault(panel.op, panel.id, code)) close();
            }}
          >
            <p>{panel.title}</p>
            <label>
              PIN · 6 to 12 digits
              <input
                type="password"
                inputMode="numeric"
                name="code"
                autoComplete="off"
                pattern="[0-9]{6,12}"
                maxLength={12}
                required
              />
            </label>
            {panel.op === "protect" && (
              <label>
                Confirm PIN
                <input
                  type="password"
                  inputMode="numeric"
                  name="confirm"
                  required
                  autoComplete="off"
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="action">{names[panel.op]}</button>
          </form>
        </Modal>
      )}
    </StoryShell>
  );
}
