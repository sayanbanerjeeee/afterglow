import "server-only";
import type { Session } from "../config";
import { admin, check, DriveError } from "./security";
import type { Drive } from "./google";
import { file, fields, metadata, supported, type FileInfo } from "./files";
import type { Stamp } from "@/types/capture";
import { videoTime } from "./video-time";
type Change = { fileId: string; removed?: boolean; file?: FileInfo };
type RecordRow = {
  id: string;
  drive_file_id: string;
  drive_name: string;
  title: string;
  capture_date: string;
  drive_metadata?: Partial<Stamp>;
  drive_checksum?: string;
  width: number;
  height: number;
  duration_seconds?: number;
};
const columns =
  "id,drive_file_id,drive_name,title,capture_date,drive_metadata,drive_checksum,width,height,duration_seconds";
const memoryQuery = (s: Session, d: Drive) =>
  admin()
    .from("memories")
    .select(columns)
    .eq("couple_id", s.coupleId)
    .eq("drive_account", d.row.provider_account_id);
async function apply(s: Session, d: Drive, row: RecordRow, f?: FileInfo) {
  const status = !f
    ? "missing"
    : f.trashed
      ? "trashed"
      : !supported(f.mimeType) || f.capabilities?.canDownload === false
        ? "unsupported"
        : "ready";
  let updates: object = {
    drive_status: status,
    drive_synced_at: new Date().toISOString(),
  };
  if (status === "ready" && f) {
    const prev = row.drive_metadata;
    const cached =
      prev?.capture &&
      prev.time &&
      prev.source &&
      row.drive_checksum &&
      row.drive_checksum === f.sha256Checksum
        ? { capture: prev.capture, time: prev.time, source: prev.source }
        : undefined;
    const stamp =
      cached?.source === "video"
        ? cached
        : ((await videoTime(d, f)) ??
          (cached?.source === "modified" && !f.imageMediaMetadata?.time
            ? cached
            : undefined));
    const details = metadata(
      f,
      {
        width: row.width,
        height: row.height,
        duration: row.duration_seconds,
      },
      stamp,
    );
    updates = {
      ...details,
      ...(row.title === row.drive_name.slice(0, 145)
        ? { title: f.name.slice(0, 145) }
        : {}),
      ...(row.capture_date === prev?.capture
        ? { capture_date: details.drive_metadata.capture }
        : {}),
    };
  }
  const write = (values: object) =>
    admin()
      .from("memories")
      .update(values)
      .eq("id", row.id)
      .eq("couple_id", s.coupleId)
      .eq("drive_account", d.row.provider_account_id);
  const { error } = await write(updates);
  if (error?.code === "23505")
    check(
      (
        await write({
          drive_status: "duplicate",
          drive_synced_at: new Date().toISOString(),
        })
      ).error,
    );
  else check(error);
}
export async function sync(s: Session, d: Drive, after?: string) {
  const db = admin();
  if (after !== undefined) {
    const query = memoryQuery(s, d).order("id").limit(8);
    if (after) query.gt("id", after);
    const { data, error } = await query;
    check(error);
    const rows = data as unknown as RecordRow[];
    await Promise.all(
      rows.map(async (row) => {
        let f;
        try {
          f = await file(d, row.drive_file_id);
        } catch (e) {
          if (!(e instanceof DriveError && [403, 404].includes(e.status)))
            throw e;
        }
        await apply(s, d, row, f);
      }),
    );
    return {
      updated: rows.length,
      after: rows.length === 8 ? rows.at(-1)?.id : null,
    };
  }
  const token = d.row.page_token;
  if (!token) throw new DriveError("Reconnect Drive to initialise sync.", 409);
  const params = new URLSearchParams({
    pageToken: token,
    pageSize: "50",
    includeRemoved: "true",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
    fields:
      "nextPageToken,newStartPageToken,changes(fileId,removed,file(" +
      fields +
      "))",
  });
  const page = await d.json<{
    nextPageToken?: string;
    newStartPageToken?: string;
    changes: Change[];
  }>("changes?" + params);
  const changes = new Map(
    page.changes.filter((c) => c.fileId).map((c) => [c.fileId, c]),
  );
  let updated = 0;
  if (changes.size) {
    const { data, error } = await memoryQuery(s, d).in("drive_file_id", [
      ...changes.keys(),
    ]);
    check(error);
    for (const row of data as unknown as RecordRow[]) {
      const item = changes.get(row.drive_file_id)!;
      await apply(s, d, row, item.removed ? undefined : item.file);
      updated++;
    }
  }
  const next = page.nextPageToken || page.newStartPageToken;
  if (!next) throw new DriveError("No synchronisation cursor returned.", 503);
  const { error } = await db
    .from("drive_connections")
    .update({
      page_token: next,
      ...(!page.nextPageToken ? { last_sync: new Date().toISOString() } : {}),
    })
    .eq("couple_id", s.coupleId)
    .eq("revision", d.row.revision)
    .eq("page_token", token)
    .select("id")
    .single();
  check(error);
  return { updated, more: !!page.nextPageToken };
}
