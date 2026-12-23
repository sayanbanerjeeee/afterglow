"use client";
import { useLibrary } from "@/components/provider";
import { StoryShell, useDay } from "@/components/story/shared";
import { logout } from "@/app/login/actions";
import { Photo } from "@/components/media";
import Link from "next/link";
import { useState } from "react";
export default function Settings() {
  const { demo, user, partner, started, cover, memories, profile } =
    useLibrary();
  const today = useDay();
  const [saved, show] = useState(false);
  const images = memories.filter((x) => !x.isVideo && !x.video);
  function choices(id?: string) {
    return (
      <>
        <option value="">None</option>
        {id && !images.some((m) => m.id === id) && (
          <option value={id}>Unavailable photo</option>
        )}
        {images.map((m) => (
          <option value={m.id} key={m.id}>
            {m.title}
          </option>
        ))}
      </>
    );
  }
  return (
    <StoryShell
      title="Couple profiles"
      action={
        <div className="flex flex-wrap items-center gap-5">
          <Link className="underline" href="/settings/soundtracks">
            Soundtracks
          </Link>
          <Link className="action" href="/settings/drive">
            Google Drive
          </Link>
        </div>
      }
    >
      {demo && <p className="mb-6">Demo changes reset on refresh.</p>}
      <div className="profile-spread">
        <div>
          {[user, partner].map((p) => {
            if (!p) return null;
            const photo = images.find((m) => m.id === p.portrait);
            return (
              <article key={p.id}>
                {photo ? (
                  <Photo item={photo} />
                ) : (
                  <span className="monogram">{p.name[0]}</span>
                )}
                <div>
                  <h2>{p.name}</h2>
                  <p>{p.bio}</p>
                </div>
              </article>
            );
          })}
          <Link className="underline" href="/museum">
            Enter museum
          </Link>
          {!demo && (
            <form action={logout}>
              <button className="underline mt-6">Sign out</button>
            </form>
          )}
        </div>
        <form
          className="editor"
          onChange={() => show(false)}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              get = (name: string) => String(f.get(name) || "").trim();
            show(
              await profile({
                name: get("name"),
                bio: get("bio"),
                format: get("format"),
                started: get("started") || undefined,
                cover: get("cover") || undefined,
                portrait: get("portrait") || undefined,
              }),
            );
          }}
        >
          <h3>Your profile</h3>
          <label>
            Display name
            <input
              name="name"
              defaultValue={user.name}
              pattern=".*\S.*"
              required
              maxLength={60}
            />
          </label>
          <label>
            Bio
            <textarea
              rows={3}
              name="bio"
              defaultValue={user.bio}
              maxLength={500}
            />
          </label>
          <label>
            Profile photograph
            <select name="portrait" defaultValue={user.portrait || ""}>
              {choices(user.portrait)}
            </select>
          </label>
          <label>
            Preferred date format
            <select defaultValue={user.format} name="format">
              <option value="en-GB">16 Jun 2025</option>
              <option value="en-US">Jun 16, 2025</option>
              <option value="iso">2025-06-16</option>
            </select>
          </label>
          <h3>Shared details</h3>
          <label>
            Relationship start date
            <input
              name="started"
              type="date"
              max={today}
              defaultValue={started}
            />
          </label>
          <label>
            Shared cover photograph
            <select name="cover" defaultValue={cover || ""}>
              {choices(cover)}
            </select>
          </label>
          <p>
            Choose photographs from your collection. Use Upload to add a new
            one.
          </p>
          <button className="action">Save profile</button>
          {saved && <p role="status">Changes saved.</p>}
        </form>
      </div>
    </StoryShell>
  );
}
