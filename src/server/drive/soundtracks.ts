import "server-only";
import type { Session } from "../config";
import { admin, check, DriveError, privateHeaders } from "./security";
import type { Drive } from "./google";
import { folderType } from "@/types/drive";
import { audioTypes, registry, type Track } from "@/types/score";
import { file, type FileInfo } from "./files";
import { parseWebStream } from "music-metadata";

export async function soundFolder(s: Session, d: Drive) {
  const folders = d.row.folders;
  if (folders.Soundtracks) return folders.Soundtracks;
  const tag = s.coupleId + "-Soundtracks";
  const q =
    "trashed=false and mimeType='" +
    folderType +
    "' and name='Soundtracks' and '" +
    folders.root +
    "' in parents";
  const { files } = await d.json<{ files: { id: string }[] }>(
    "files?" + new URLSearchParams({ q, fields: "files(id)" }),
  );
  const { id } =
    files[0] ??
    (await d.json<{ id: string }>("files?fields=id", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Soundtracks",
        mimeType: folderType,
        parents: [folders.root],
        appProperties: { afterglowFolder: tag },
      }),
    }));
  const result = await admin()
    .from("drive_connections")
    .update({ folders: { ...folders, Soundtracks: id } })
    .eq("couple_id", s.coupleId)
    .eq("revision", d.row.revision)
    .select("id")
    .single();
  check(result.error);
  return id;
}
export async function catalog(s: Session): Promise<Track[]> {
  const db = admin();
  const { data, error } = await db
    .from("soundtracks")
    .select("metadata")
    .eq("couple_id", s.coupleId);
  check(error);
  const current = (data ?? []).map((row) => row.metadata as Track);
  const missing = registry.filter((t) => !current.some((x) => x.id === t.id));
  if (missing.length)
    check(
      (
        await db.from("soundtracks").upsert(
          missing.map((t) => ({
            id: t.id,
            couple_id: s.coupleId,
            metadata: t,
          })),
          { ignoreDuplicates: true, onConflict: "couple_id,id" },
        )
      ).error,
    );
  return [...current, ...missing].sort(
    (a, b) =>
      registry.findIndex((t) => t.id === a.id) -
      registry.findIndex((t) => t.id === b.id),
  );
}
export async function saveTrack(s: Session, t: Track) {
  const { error } = await admin()
    .from("soundtracks")
    .upsert(
      {
        id: t.id,
        couple_id: s.coupleId,
        metadata: t,
        drive_file_id: t.file?.id ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "couple_id,id" },
    );
  if (error?.code === "23505")
    throw new DriveError("That recording is already linked.", 409);
  check(error);
  return t;
}
export async function scan(s: Session, d: Drive, tracks: Track[]) {
  const folder = await soundFolder(s, d);
  const files: FileInfo[] = [];
  let pageToken = "";
  do {
    const query = new URLSearchParams({
      q: "trashed=false and '" + folder + "' in parents",
      fields:
        "nextPageToken,files(id,name,mimeType,size,sha256Checksum,modifiedTime)",
      pageSize: "500",
      ...(pageToken ? { pageToken } : {}),
    });
    const page = await d.json<{ files: FileInfo[]; nextPageToken?: string }>(
      "files?" + query,
    );
    files.push(
      ...page.files.filter((f) => audioTypes.some((a) => a === f.mimeType)),
    );
    pageToken = page.nextPageToken || "";
  } while (pageToken);
  for (const t of tracks) {
    if (!t.file) continue;
    const f = files.find((x) => x.id === t.file?.id);
    const missing =
      !f ||
      f.sha256Checksum !== t.file.hash ||
      f.modifiedTime !== t.file.modified;
    if (missing !== !!t.file.missing) {
      t.file.missing = missing;
      await saveTrack(s, t);
    }
  }
  return { folder, files, tracks };
}
async function inspectAudio(s: Session, d: Drive, id: string) {
  const f = await file(d, id);
  if (
    !f.parents?.includes(await soundFolder(s, d)) ||
    f.trashed ||
    !audioTypes.some((x) => x === f.mimeType) ||
    !f.size ||
    Number(f.size) > 128 * 1024 ** 2
  )
    throw new DriveError("Select an audio file in Soundtracks up to 128 MB.");
  const response = await d.request(
    "files/" + encodeURIComponent(id) + "?alt=media",
    { signal: AbortSignal.timeout(45000) },
  );
  if (!response.body) throw new DriveError("No audio stream.");
  try {
    const { format, common } = await parseWebStream(
      response.body,
      { mimeType: f.mimeType, size: Number(f.size) },
      { duration: true },
    );
    if (
      !format.duration ||
      !Number.isFinite(format.duration) ||
      !format.codec ||
      format.trackInfo?.some((x) => x.video)
    )
      throw Error();
    return { duration: format.duration, common, f };
  } catch (e) {
    if (e instanceof DriveError) throw e;
    throw new DriveError(
      "Could not read recording metadata for " + f.name,
      422,
    );
  } finally {
    await response.body.cancel().catch(() => {});
  }
}
export async function coverArt(s: Session, d: Drive, id: string) {
  const { common } = await inspectAudio(s, d, id);
  const picture = common.picture?.find((p) =>
    ["image/jpeg", "image/webp", "image/png"].includes(p.format),
  );
  if (!picture) throw new DriveError("No supported artwork.", 404);
  return new Response(new Uint8Array(picture.data), {
    headers: {
      ...privateHeaders,
      "Content-Type": picture.format,
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
export async function attachAudio(s: Session, d: Drive, t: Track, id: string) {
  const { duration, common, f } = await inspectAudio(s, d, id);
  const gain = common.replayGainTrackGain?.dB;
  return await saveTrack(s, {
    ...t,
    skipAuto: false,
    artist: common.artist || t.artist,
    film: t.film || common.album,
    gain:
      gain === undefined
        ? t.gain
        : Math.min(1.5, Math.max(0.2, 10 ** (gain / 20))),
    start: t.start < duration ? t.start : 0,
    end: t.end && t.end <= duration ? t.end : null,
    file: {
      id,
      name: f.name,
      mime: f.mimeType,
      duration,
      size: Number(f.size),
      hash: f.sha256Checksum,
      artwork: !!common.picture?.length,
      modified: f.modifiedTime,
    },
  });
}
