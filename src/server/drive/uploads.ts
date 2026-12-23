import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { chunkSize, mediaTypes } from "@/types/drive";
import { imageType } from "@/types/media-header";
import { audioTypes } from "@/types/score";
import { soundFolder } from "./soundtracks";
import { admin, check, DriveError, seal, unseal } from "./security";
import { uploadApi, type Drive } from "./google";
import type { Session } from "../config";
import { attach, duplicate, file, fields, type FileInfo } from "./files";

const commonUpload = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[^\x00-\x1f]+$/),
  size: z
    .int()
    .positive()
    .max(5 * 1024 ** 4),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  modified: z.iso.datetime().optional(),
});
export const uploadSpec = z.union([
  commonUpload.extend({
    mime: z.enum(mediaTypes),
    vault: z.boolean(),
    width: z.int().positive(),
    height: z.int().positive(),
    date: z.iso.date(),
    duration: z.number().nonnegative().optional(),
  }),
  commonUpload.extend({
    mime: z.enum(audioTypes),
    vault: z.literal(false),
    size: z
      .int()
      .positive()
      .max(128 * 1024 ** 2),
  }),
]);
type Upload = z.infer<typeof uploadSpec>;
type Job = {
  id: string;
  user_id: string;
  revision: string;
  drive_id: string;
  mime_type: string;
  file_size: number;
  checksum: string;
  sealed_url: string;
  metadata: Upload;
  is_vault: boolean;
};
function jobs(s: Session) {
  return admin().from("drive_uploads").select("*").eq("couple_id", s.coupleId);
}
function binding(s: Session, id: string) {
  return "upload:" + s.coupleId + ":" + s.userId + ":" + id;
}
async function erase(s: Session, id: string) {
  check(
    (
      await admin()
        .from("drive_uploads")
        .delete()
        .eq("id", id)
        .eq("couple_id", s.coupleId)
        .eq("user_id", s.userId)
    ).error,
  );
}
export async function begin(s: Session, d: Drive, input: Upload) {
  const db = admin();
  check(
    (
      await db
        .from("drive_uploads")
        .delete()
        .eq("couple_id", s.coupleId)
        .lt("expires_at", new Date().toISOString())
    ).error,
  );
  const audio = input.mime.startsWith("audio/");
  if (audio && (input.vault || input.size > 128 * 1024 * 1024))
    throw new DriveError("Audio must be under 128 MB and outside the vault.");
  if (!audio && (await duplicate(s, undefined, input.hash)))
    return { done: true, duplicate: true };
  const previous = await jobs(s).eq("checksum", input.hash).maybeSingle();
  check(previous.error);
  if (previous.data) {
    if (previous.data.user_id !== s.userId)
      throw new DriveError("Your partner has this upload in progress.", 409);
    if (
      previous.data.revision === d.row.revision &&
      previous.data.mime_type === input.mime &&
      Number(previous.data.file_size) === input.size
    )
      return { id: previous.data.id, resume: true };
    await erase(s, previous.data.id);
  }
  const folder = audio
    ? await soundFolder(s, d)
    : d.row.folders[
        input.vault
          ? "Vault"
          : input.mime.startsWith("video/")
            ? "Videos"
            : "Photos"
      ];
  const id = randomUUID();
  const { ids } = await d.json<{ ids: string[] }>(
    "files/generateIds?count=1&space=drive",
  );
  const driveId = ids[0];
  const url = new URL(uploadApi);
  url.searchParams.set("uploadType", "resumable");
  url.searchParams.set("fields", fields);
  const init = await d.request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Upload-Content-Type": input.mime,
      "X-Upload-Content-Length": String(input.size),
    },
    body: JSON.stringify({
      id: driveId,
      name: input.name,
      mimeType: input.mime,
      parents: [folder],
      appProperties: { afterglowUpload: id },
    }),
  });
  const location = init.headers.get("location");
  if (!location || !location.startsWith(uploadApi + "?"))
    throw new DriveError("Invalid resumable session.", 503);
  const { error } = await db.from("drive_uploads").insert({
    id,
    user_id: s.userId,
    couple_id: s.coupleId,
    revision: d.row.revision,
    drive_id: driveId,
    checksum: input.hash,
    file_size: input.size,
    mime_type: input.mime,
    is_vault: input.vault,
    metadata: input,
    sealed_url: seal(location, binding(s, id)),
  });
  if (error?.code === "23505")
    throw new DriveError("Upload already started. Retry to resume.", 409);
  check(error);
  return { id, resume: false };
}
async function complete(s: Session, d: Drive, job: Job, f: FileInfo) {
  if (
    f.id !== job.drive_id ||
    Number(f.size) !== job.file_size ||
    f.mimeType !== job.mime_type ||
    (f.sha256Checksum && f.sha256Checksum !== job.checksum)
  )
    throw new DriveError(
      "Drive verification failed. Check the original before retrying.",
      422,
    );
  if (job.mime_type.startsWith("audio/")) {
    await erase(s, job.id);
    return { done: true, duplicate: false, offset: job.file_size };
  }
  const result = await attach(
    s,
    d,
    { ...f, sha256Checksum: f.sha256Checksum || job.checksum },
    job.is_vault,
    "width" in job.metadata ? job.metadata : undefined,
  );
  await erase(s, job.id);
  return {
    done: true,
    duplicate: result === "duplicate",
    offset: job.file_size,
  };
}
export function validHeader(type: string, bytes: Buffer) {
  if (type.startsWith("image/")) return imageType(bytes) === type;
  const head = bytes.subarray(0, 20).toString("latin1");
  switch (type) {
    case "audio/mpeg":
    case "audio/mp3":
    case "audio/aac":
      return (
        head.startsWith("ID3") || (bytes[0] === 255 && (bytes[1] & 224) === 224)
      );
    case "audio/mp4":
    case "audio/x-m4a":
      return head.slice(4, 8) === "ftyp";
    case "audio/wav":
    case "audio/x-wav":
      return head.startsWith("RIFF") && head.slice(8, 12) === "WAVE";
    case "audio/ogg":
      return head.startsWith("OggS");
    case "audio/flac":
    case "audio/x-flac":
      return head.startsWith("fLaC");
    case "audio/webm":
    case "video/webm":
      return bytes.subarray(0, 4).toString("hex") === "1a45dfa3";
    case "video/mp4":
    case "video/quicktime":
      return ["ftyp", "moov", "mdat", "wide"].includes(head.slice(4, 8));
    default:
      return false;
  }
}
export async function transfer(s: Session, d: Drive, id: string, req: Request) {
  const { data, error } = await jobs(s)
    .eq("id", id)
    .eq("user_id", s.userId)
    .eq("revision", d.row.revision)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  check(error);
  if (!data)
    throw new DriveError("Upload expired. Select the file again.", 410);
  const job = data as Job;
  const url = new URL(unseal<string>(job.sealed_url, binding(s, id)));
  if (req.method === "DELETE") {
    await erase(s, id);
    return { cancelled: true };
  }
  const probe = req.method === "POST";
  let body: Buffer<ArrayBuffer> | undefined,
    range = "bytes */" + job.file_size;
  if (!probe) {
    const offset = Number(req.headers.get("x-upload-offset") ?? NaN);
    const length = Math.min(chunkSize, job.file_size - offset);
    const declared = req.headers.get("content-length");
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      length < 1 ||
      (declared !== null && Number(declared) !== length) ||
      !req.body
    )
      throw new DriveError("Invalid upload range.", 416);
    // HTTP/2 clients can omit Content-Length. Enforce the bound while reading.
    body = Buffer.alloc(length);
    const reader = req.body.getReader();
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (received + value.length > length) {
        await reader.cancel();
        throw new DriveError("Upload chunk too large.", 413);
      }
      body.set(value, received);
      received += value.length;
    }
    if (length !== received)
      throw new DriveError("Upload interrupted. Retry to resume.", 503);
    if (offset === 0 && !validHeader(job.mime_type, body)) {
      const detected = imageType(body);
      throw new DriveError(
        detected
          ? "This file contains " +
              detected +
              " data. Reload Afterglow and select the original again to correct its format."
          : "Unrecognized file format. Select a supported original photo, video or audio file.",
        422,
      );
    }
    range =
      "bytes " + offset + "-" + (offset + length - 1) + "/" + job.file_size;
  }
  const res = await d.request(
    url,
    {
      method: "PUT",
      body,
      headers: {
        "Content-Type": job.mime_type,
        "Content-Range": range,
        "Content-Length": String(body?.length || 0),
      },
      signal: req.signal,
    },
    [308, 404, 410],
  );
  if (res.status === 308) {
    const reported = res.headers.get("range");
    const offset = reported
      ? Number(/^bytes=0-(\d+)$/.exec(reported)?.[1]) + 1
      : 0;
    if (!Number.isSafeInteger(offset) || offset > job.file_size)
      throw new DriveError("Invalid Drive progress.", 503);
    return { offset };
  }
  if (!res.ok) {
    // A lost final response can leave a completed file behind. Reconcile by its preallocated ID.
    try {
      return await complete(s, d, job, await file(d, job.drive_id));
    } catch (e) {
      if (!(e instanceof DriveError && e.status === 404)) throw e;
      await erase(s, id);
      throw new DriveError(
        "Upload expired. Retry to start a new session.",
        410,
      );
    }
  }
  return complete(s, d, job, await res.json());
}
