"use server";

import { z } from "zod";
import { session } from "../session";
import { kinds } from "@/types/library";
import { loadFavourites, loadLibrary } from "./collection";
const id = z.uuid();
const title = z.string().trim().min(1).max(150);
const text = z.string().max(20000);
const date = z.iso.date();
const metadata = z.object({
  id,
  title,
  date,
  story: text,
  caption: text,
  tags: z.array(z.string().max(100)).max(100),
  location: z.string().max(500),
  vault: z.boolean().optional(),
});
const change = z.discriminatedUnion("type", [
  z.object({ type: z.literal("renameMemory"), id, title }),
  z.object({ type: z.literal("memory"), item: metadata }),

  z.object({ type: z.literal("deleteMemory"), id }),
  z.object({
    type: z.literal("album"),
    album: z.object({
      id,
      title: title.max(90),
      description: text,
      ids: z.array(id),
      cover: id.optional(),
    }),
  }),
  z.object({ type: z.literal("deleteAlbum"), id }),
  z.object({
    type: z.literal("favourites"),
    ids: z.array(id).min(1),
    save: z.boolean(),
  }),
  z.object({
    type: z.literal("note"),
    memory: id,
    body: z.string().trim().min(1).max(600),
    id: id.optional(),
  }),
  z.object({ type: z.literal("deleteNote"), id }),
  z.object({
    type: z.literal("profile"),
    name: title.max(60),
    bio: z.string().max(500),
    portrait: id.optional(),
    cover: id.optional(),
    started: date.optional(),
    format: z.enum(["en-GB", "en-US", "iso"]),
  }),
  z.object({
    type: z.literal("vault"),
    operation: z.enum(["protect", "remove", "unlock", "lock"]),
    target: id.optional(),
    code: z.string().max(12),
  }),
  z.object({
    type: z.literal("entry"),
    entry: z.object({
      id,
      kind: z.enum(kinds),
      title,
      body: text,
      date,
      status: z.enum(["draft", "delivered"]).optional(),
      delivery: z.iso.datetime({ offset: true }).optional(),
      mood: z.string().max(40).optional(),
      attachments: z.array(id).max(24).optional(),
      category: z
        .enum(["Birthday", "Anniversary", "Milestone", "Other"])
        .optional(),
      yearly: z.boolean().optional(),
    }),
    create: z.boolean(),
  }),
  z.object({ type: z.literal("deleteEntry"), kind: z.enum(kinds), id }),
  z.object({ type: z.literal("read"), id }),
]);
export async function inboxCount() {
  const current = await session();
  if (!current) return null;
  const result = await current.db
    .from("letters")
    .select("id", { head: true, count: "exact" })
    .eq("recipient_id", current.userId)
    .eq("delivery_status", "delivered");
  return result.count;
}
export async function touchVault() {
  const current = await session();
  if (!current) return false;
  const { data, error } = await current.db.rpc("vault_action", {
    target: null,
    operation: "touch",
    code: "",
  });
  return !error && data === "ok";
}
export async function persist(input: unknown) {
  const parsed = change.safeParse(input);
  if (!parsed.success)
    return { error: "Please check the fields and try again." } as const;
  const op = parsed.data;
  try {
    const current = await session();
    if (!current)
      return {
        error: "Your session has ended. Sign in again.",
        expired: true,
      } as const;
    const { db, userId, coupleId } = current;
    const couple_id = coupleId;
    async function check(query: PromiseLike<{ error: unknown }>) {
      const { error } = await query;
      if (error) throw Error("Write failed");
    }
    switch (op.type) {
      case "renameMemory":
        await check(
          db
            .from("memories")
            .update({ title: op.title })
            .eq("id", op.id)
            .eq("couple_id", coupleId)
            .select("id")
            .single(),
        );
        break;
      case "memory": {
        const m = op.item;
        const fields = {
          title: m.title,
          story: m.story,
          capture_date: m.date,
          description: m.caption,
          tags: m.tags,
          location: m.location,
          is_vault: !!m.vault,
        };

        await check(
          db
            .from("memories")
            .update(fields)
            .eq("id", m.id)
            .select("id")
            .single(),
        );
        break;
      }
      case "deleteMemory":
        await check(
          db.from("memories").delete().eq("id", op.id).select("id").single(),
        );
        break;
      case "album": {
        const a = op.album;
        await check(
          db.rpc("save_album", {
            album_id_in: a.id,
            title_in: a.title,
            description_in: a.description,
            cover_in: a.cover ?? null,
            ids_in: a.ids,
          }),
        );
        break;
      }
      case "deleteAlbum":
        await check(
          db.from("albums").delete().eq("id", op.id).select("id").single(),
        );
        break;
      case "favourites":
        if (op.save)
          await check(
            db.from("favourites").upsert(
              op.ids.map((memory_id) => ({
                memory_id,
                user_id: userId,
                couple_id,
              })),
              { onConflict: "user_id,memory_id", ignoreDuplicates: true },
            ),
          );
        else
          for (let i = 0; i < op.ids.length; i += 100)
            await check(
              db
                .from("favourites")
                .delete()
                .eq("user_id", userId)
                .in("memory_id", op.ids.slice(i, i + 100)),
            );
        return { favourites: await loadFavourites(current) } as const;
      case "note":
        await check(
          op.id
            ? db
                .from("memory_notes")
                .update({ body: op.body })
                .eq("id", op.id)
                .eq("memory_id", op.memory)
                .select("id")
                .single()
            : db.from("memory_notes").insert({
                couple_id,
                author_id: userId,
                memory_id: op.memory,
                body: op.body,
              }),
        );
        break;
      case "deleteNote":
        await check(
          db
            .from("memory_notes")
            .delete()
            .eq("id", op.id)
            .select("id")
            .single(),
        );
        break;
      case "vault": {
        const { data, error } = await db.rpc("vault_action", {
          operation: op.operation,
          target: op.target ?? null,
          code: op.code,
        });
        if (error) throw Error("Vault unavailable");
        if (data !== "ok") return { error: String(data) } as const;
        break;
      }
      case "profile":
        await check(
          db.rpc("story_profile", {
            display_in: op.name,
            bio_in: op.bio,
            portrait_in: op.portrait ?? null,
            cover_in: op.cover ?? null,
            started_in: op.started ?? null,
            format_in: op.format,
          }),
        );
        break;
      case "entry": {
        const e = op.entry,
          fields = {
            title: e.title,
            body: e.body,
            entry_date: e.date,
            ...(e.kind === "special_dates"
              ? { category: e.category ?? "Milestone", yearly: !!e.yearly }
              : e.kind === "journal_entries"
                ? { mood: e.mood || null, attachments: e.attachments ?? [] }
                : {}),
          };
        if (e.kind === "letters") {
          const draft = e.status !== "delivered";
          const letter = {
            ...fields,
            is_draft: draft,
            delivery_status: draft ? "draft" : "delivered",
            delivered_at: draft
              ? null
              : (e.delivery ?? new Date().toISOString()),
          };
          if (op.create) {
            const partner = await db
              .from("couple_members")
              .select("user_id")
              .eq("couple_id", coupleId)
              .neq("user_id", userId)
              .single();
            if (!partner.data) throw Error("Missing recipient");
            await check(
              db.from("letters").insert({
                ...letter,
                id: e.id,
                couple_id,
                sender_id: userId,
                recipient_id: partner.data.user_id,
              }),
            );
          } else
            await check(
              db
                .from("letters")
                .update(letter)
                .eq("id", e.id)
                .select("id")
                .single(),
            );
        } else
          await check(
            op.create
              ? db
                  .from(e.kind)
                  .insert({ ...fields, id: e.id, couple_id, author_id: userId })
              : db
                  .from(e.kind)
                  .update(fields)
                  .eq("id", e.id)
                  .select("id")
                  .single(),
          );
        break;
      }
      case "deleteEntry":
        await check(
          db.from(op.kind).delete().eq("id", op.id).select("id").single(),
        );
        break;
      case "read":
        await check(db.rpc("read_letter", { letter_id: op.id }));
        break;
    }
    return { data: await loadLibrary(current) } as const;
  } catch {
    return {
      error:
        "Could not confirm this change. Refresh to check the collection before retrying.",
    } as const;
  }
}
