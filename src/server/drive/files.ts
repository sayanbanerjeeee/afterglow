import "server-only";
import type { Session } from "../config";
import { admin, check, DriveError } from "./security";
import type { Drive } from "./google";
import { mediaTypes, folderType, type Candidate } from "@/types/drive";
import {
  cameraTime,
  filenameTime,
  indiaTime,
  type Stamp,
} from "@/types/capture";
import { videoTime } from "./video-time";
export const fields =
  "id,name,mimeType,trashed,modifiedTime,createdTime,size,sha256Checksum,parents,imageMediaMetadata(width,height,time,rotation),videoMediaMetadata(width,height,durationMillis),capabilities(canDownload,canTrash)";
export type FileInfo = {
  id: string;
  name: string;
  mimeType: string;
  trashed?: boolean;
  modifiedTime: string;
  createdTime: string;
  size?: string;
  sha256Checksum?: string;
  parents?: string[];
  imageMediaMetadata?: {
    width: number;
    height: number;
    time?: string;
    rotation?: number;
  };
  videoMediaMetadata?: {
    width: number;
    height: number;
    durationMillis?: string;
  };
  capabilities?: { canDownload?: boolean; canTrash?: boolean };
};
export const supported = (type: string) => mediaTypes.some((t) => t === type);
export function file(d: Drive, id: string) {
  return d.json<FileInfo>(
    "files/" +
      encodeURIComponent(id) +
      "?supportsAllDrives=true&fields=" +
      fields,
  );
}
function capture(f: FileInfo, modified?: string) {
  return (
    cameraTime(f.imageMediaMetadata?.time) ??
    filenameTime(f.name) ??
    (modified
      ? indiaTime(modified, "modified")
      : indiaTime(f.createdTime, "drive"))
  );
}
export function metadata(
  f: FileInfo,
  fallback?: { width: number; height: number; duration?: number },
  stamp: Stamp = capture(f),
) {
  const media = f.imageMediaMetadata || f.videoMediaMetadata;
  const rotated = !!((f.imageMediaMetadata?.rotation || 0) % 2);
  const width = media?.width || fallback?.width || 1,
    height = media?.height || fallback?.height || 1;
  return {
    drive_name: f.name,
    drive_modified_at: f.modifiedTime,
    drive_checksum: f.sha256Checksum || null,
    drive_synced_at: new Date().toISOString(),
    drive_status: "ready",
    mime_type: f.mimeType,
    width: rotated ? height : width,
    height: rotated ? width : height,
    duration_seconds: f.videoMediaMetadata?.durationMillis
      ? Number(f.videoMediaMetadata.durationMillis) / 1000
      : (fallback?.duration ?? null),
    file_size: f.size ? Number(f.size) : null,
    drive_metadata: { ...stamp, parents: f.parents || [] },
  };
}
export async function duplicate(
  s: Session,
  id?: string,
  hash?: string,
): Promise<boolean> {
  if (!id && !hash) return false;
  const search = admin()
    .from("memories")
    .select("id")
    .eq("couple_id", s.coupleId);
  const { data, error } = await (
    id
      ? search.eq("drive_file_id", id)
      : search.eq("drive_checksum", hash!).eq("drive_status", "ready")
  ).limit(1);
  check(error);
  if (data?.length) return true;
  return id && hash ? duplicate(s, undefined, hash) : false;
}
export function assertMedia(f: FileInfo) {
  if (
    f.trashed ||
    !supported(f.mimeType) ||
    f.capabilities?.canDownload === false ||
    !Number(f.size)
  )
    throw new DriveError("File is unavailable, empty, or unsupported.", 422);
}
export async function attach(
  s: Session,
  d: Drive,
  f: FileInfo,
  vault = false,
  fallback?: {
    width: number;
    height: number;
    duration?: number;
    date?: string;
    modified?: string;
  },
) {
  assertMedia(f);
  const stamp = (await videoTime(d, f)) ?? capture(f, fallback?.modified);
  const db = admin();
  const { error } = await db.from("memories").insert({
    couple_id: s.coupleId,
    uploader_id: s.userId,
    title: f.name.slice(0, 145),
    capture_date:
      stamp.source === "drive" && fallback?.date
        ? fallback.date
        : stamp.capture,
    drive_file_id: f.id,
    drive_account: d.row.provider_account_id,
    is_vault: vault || !!f.parents?.includes(d.row.folders.Vault),
    ...metadata(f, fallback, stamp),
  });
  if (error?.code === "23505") return "duplicate";
  check(error);
  return "added";
}
export async function preview(s: Session, d: Drive, ids: string[]) {
  return Promise.all(
    ids.map(async (id): Promise<Candidate> => {
      try {
        const visible = await s.db.rpc("candidate_visible", { file_in: id });
        check(visible.error);
        if (!visible.data)
          return {
            id,
            name: "Private album",
            mimeType: "",
            problem: "Unlock the album in Vault first.",
          };
        const f = await file(d, id);
        const info = {
          id,
          name: f.name,
          mimeType: f.mimeType,
          size: f.size,
          date: capture(f).capture,
        };
        if (f.mimeType === folderType && !f.trashed) return info;
        try {
          assertMedia(f);
        } catch {
          return { ...info, problem: "Unavailable or unsupported" };
        }
        return { ...info, duplicate: await duplicate(s, id, f.sha256Checksum) };
      } catch (e) {
        if (e instanceof DriveError && [403, 404].includes(e.status))
          return {
            id,
            name: "Access unavailable",
            mimeType: "",
            problem: "Select this file with the connected account.",
          };
        throw e;
      }
    }),
  );
}
export async function children(d: Drive, id: string, pageToken?: string) {
  const parent = await file(d, id);
  if (parent.mimeType !== folderType || parent.trashed)
    throw new DriveError("Choose an available folder.");
  const query = new URLSearchParams({
    q: "'" + id + "' in parents and trashed=false",
    fields: "nextPageToken,files(id,mimeType)",
    pageSize: "100",
    spaces: "drive",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  if (pageToken) query.set("pageToken", pageToken);
  return d.json<{
    nextPageToken?: string;
    files: { id: string; mimeType: string }[];
  }>("files?" + query);
}
export async function trash(s: Session, d: Drive, id: string) {
  const { data, error } = await s.db
    .from("memories")
    .select("drive_file_id,drive_account")
    .eq("couple_id", s.coupleId)
    .eq("id", id)
    .single();
  if (
    error ||
    !data?.drive_file_id ||
    data.drive_account !== d.row.provider_account_id
  )
    throw new DriveError("Memory unavailable.", 404);
  const f = await file(d, data.drive_file_id);
  if (!f.trashed) {
    if (!f.capabilities?.canTrash)
      throw new DriveError("This account cannot trash the file.", 403);
    await d.json(
      "files/" + encodeURIComponent(f.id) + "?supportsAllDrives=true&fields=id",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trashed: true }),
      },
    );
  }
  check(
    (
      await s.db
        .from("memories")
        .delete()
        .eq("couple_id", s.coupleId)
        .eq("id", id)
        .select("id")
        .single()
    ).error,
  );
}
