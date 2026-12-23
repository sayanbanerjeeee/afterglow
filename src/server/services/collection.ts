import "server-only";
import { redirect } from "next/navigation";
import { configuration, type Session } from "../config";
import { session } from "../session";
import { kinds, type Library, type Kind, type Entry } from "@/types/library";
import type { Memory, Album } from "@/types/memory";
import { byCapture } from "@/types/memory";
import type { Stamp } from "@/types/capture";

type Rows = {
  couples: { started: string | null; cover: string | null };
  profiles: {
    id: string;
    display_name: string;
    bio: string;
    portrait: string | null;
    date_format: string;
  };
  memories: {
    id: string;
    title: string;
    description: string;
    story: string;
    capture_date: string;
    drive_metadata: Partial<Stamp> | null;
    location: string;
    tags: string[];
    uploader_id: string;
    width: number;
    height: number;
    mime_type: string;
    is_vault: boolean;
    drive_status: string | null;
    drive_name: string | null;
    drive_checksum: string | null;
  };
  albums: {
    id: string;
    cover_id: string | null;
    title: string;
    description: string;
  };
  album_memories: { memory_id: string; album_id: string };
  favourites: { memory_id: string };
  memory_notes: {
    id: string;
    memory_id: string;
    author_id: string;
    body: string;
  };
} & Record<
  Kind,
  {
    id: string;
    title: string;
    body: string;
    entry_date: string;
    author_id: string;
    sender_id: string;
    delivery_status?: Entry["status"];
    read_at?: string;
    delivered_at?: string;
    category?: string;
    yearly?: boolean;
    mood?: string;
    attachments?: string[];
  }
>;

function reader({ db }: Session) {
  // Paginate reads instead of silently dropping records at the PostgREST row limit.
  return async function read<T extends keyof Rows>(table: T, columns: string) {
    const rows: Rows[T][] = [];
    for (;;) {
      const { data, error } = await db
        .from(table)
        .select(columns)
        .order("id")
        .range(rows.length, rows.length + 499);
      if (error || !data) throw Error("Could not load " + table);
      rows.push(...(data as unknown as Rows[T][]));
      if (data.length < 500) return rows;
    }
  };
}
export async function loadFavourites(current: Session) {
  const rows = await reader(current)("favourites", "memory_id");
  return rows.map((row) => row.memory_id);
}
export async function loadLibrary(current: Session): Promise<Library> {
  const { db, userId } = current,
    read = reader(current);
  const [profiles, photos, sets, links, saved, notes, entries, couples, vault] =
    await Promise.all([
      read("profiles", "id,display_name,bio,portrait,date_format"),
      read(
        "memories",
        "id,title,description,story,capture_date,drive_metadata,location,tags,uploader_id,width,height,mime_type,is_vault,drive_status,drive_name,drive_checksum",
      ),
      read("albums", "id,title,description,cover_id"),
      read("album_memories", "album_id,memory_id"),
      loadFavourites(current),
      read("memory_notes", "id,memory_id,author_id,body,created_at"),
      Promise.all(
        kinds.map(async (kind) =>
          (
            await read(
              kind,
              kind === "letters"
                ? "id,title,body,entry_date,sender_id,delivery_status,read_at,delivered_at"
                : "id,title,body,entry_date,author_id" +
                    (kind === "journal_entries"
                      ? ",mood,attachments"
                      : kind === "special_dates"
                        ? ",category,yearly"
                        : ""),
            )
          ).map((row): Entry => ({
            kind,
            id: row.id,
            title: row.title,
            body: row.body,
            date: row.entry_date,
            authorId: row.sender_id ?? row.author_id,
            status: row.delivery_status,
            readAt: row.read_at ?? undefined,
            delivery: row.delivered_at ?? undefined,
            category: row.category,
            yearly: row.yearly,
            mood: row.mood ?? undefined,
            attachments: row.attachments,
          })),
        ),
      ),
      read("couples", "id,started,cover"),
      db.rpc("vault_list"),
    ]);
  if (vault.error) throw Error("Could not load vault");
  const people = profiles.map((p) => ({
    id: p.id,
    name: p.display_name,
    bio: p.bio,
    portrait: p.portrait ?? undefined,
    format: p.date_format,
  }));
  const user = people.find((p) => p.id === userId);
  if (!user) throw Error("Missing profile");
  const name = (id: string) =>
    people.find((p) => p.id === id)?.name || "Partner";
  const notesByPhoto = Map.groupBy(notes, (n) => n.memory_id);
  const linksByAlbum = Map.groupBy(links, (x) => x.album_id);
  const memories = photos
    .map((m): Memory => ({
      id: m.id,
      title: m.title,
      date: m.capture_date,
      time: m.drive_metadata?.time,
      timeSource: m.drive_metadata?.source,
      location: m.location,
      caption: m.description,
      story: m.story,
      author: name(m.uploader_id),
      ratio: m.width / m.height,
      tags: m.tags,
      ...(m.drive_status
        ? {
            image:
              "/api/media/" +
              m.id +
              (m.mime_type.startsWith("video/") ? "/thumbnail" : "/original"),
            thumbnail: "/api/media/" + m.id + "/thumbnail",
            texture: "/api/media/" + m.id + "/texture",
            video: m.mime_type.startsWith("video/")
              ? "/api/media/" + m.id + "/stream"
              : undefined,
            download: "/api/media/" + m.id + "/download",
            filename: m.drive_name || undefined,
            driveStatus: m.drive_status,
            checksum: m.drive_checksum || undefined,
          }
        : { image: "/api/preview/" + m.id, previewOnly: true }),
      isVideo: m.mime_type.startsWith("video/"),
      vault: m.is_vault,
      notes: (notesByPhoto.get(m.id) ?? []).map((n) => ({
        id: n.id,
        authorId: n.author_id,
        author: name(n.author_id),
        text: n.body,
      })),
    }))
    .sort((a, b) => byCapture(b, a));
  const albums = sets.map((a): Album => {
    const ids = (linksByAlbum.get(a.id) ?? []).map((x) => x.memory_id);
    return {
      id: a.id,
      title: a.title,
      description: a.description,
      ids,
      cover: a.cover_id ?? ids[0],
    };
  });
  return {
    user,
    partner: people.find((p) => p.id !== userId),
    demo: false,
    pins: vault.data,
    started: couples[0]?.started ?? undefined,
    cover: couples[0]?.cover ?? undefined,
    memories,
    albums,
    favourites: saved,
    entries: entries.flat(),
  };
}
export async function getCollection(): Promise<Library> {
  if (configuration().mode === "demo") {
    const { demo } = await import("../database/demo");
    return {
      ...demo,
      demo: true,
      pins: [],
      started: "2024-06-16",
      cover: "como",
      user: { id: "sayan", name: "Sayan" },
      partner: { id: "bhumika", name: "Bhumika" },
      favourites: ["como"],
      entries: [
        {
          kind: "letters",
          id: "evening",
          authorId: "bhumika",
          title: "One more dance",
          body: "The music ended before we did. I’m keeping that last turn under the olive trees for the next time I miss you.\n\nAlways yours,\nBhumika",
          date: "2025-06-19",
          status: "delivered",
        },
        {
          kind: "letters",
          id: "ferry",
          title: "Dear Bhumika",
          date: "2025-06-17",
          authorId: "sayan",
          body: "I still think about that missed ferry. Another hour on the lake path with you was worth every minute of waiting.",
          status: "delivered",
        },
        {
          kind: "journal_entries",
          id: "lake",
          mood: "Grateful",
          attachments: ["coffee", "como"],
          title: "Lake Como",
          date: "2025-06-16",
          authorId: "sayan",
          body: "We walked until the lights came on across the water. Neither of us remembered to check the time.",
        },
        {
          kind: "special_dates",
          id: "summer",
          yearly: true,
          category: "Milestone",
          title: "Our first summer by the lake",
          date: "2025-06-16",
          authorId: "sayan",
          body: "",
        },
      ],
    };
  }
  const current = await session();
  if (!current) redirect("/login");
  return loadLibrary(current);
}
