import { chunkSize } from "@/types/drive";
import { post, request, RequestError } from "./client";
import { imageType } from "@/types/media-header";

export async function identifyUpload(file: File) {
  const header = new Uint8Array(await file.slice(0, 80).arrayBuffer());
  const type = imageType(header);
  if (!type) {
    if (file.type.startsWith("image/"))
      throw Error(
        "Unrecognized image. Export as JPEG, PNG, WebP, GIF or AVIF and retry.",
      );
    return file;
  }
  if (file.type === type) return file;
  // Re-label the original blob without decoding or re-encoding the pixels.
  const ext = type === "image/jpeg" ? "jpg" : type.slice(6);
  const name = file.name.replace(/\.[^.]+$/, "") + "." + ext;
  return new File([file], name, { type, lastModified: file.lastModified });
}

export async function fingerprint(
  file: File,
  signal: AbortSignal,
  progress: (p: number) => void,
) {
  const { createSHA256 } = await import("hash-wasm");
  const hasher = await createSHA256();
  hasher.init();
  for (let i = 0; i < file.size; i += chunkSize) {
    signal.throwIfAborted();
    hasher.update(
      new Uint8Array(await file.slice(i, i + chunkSize).arrayBuffer()),
    );
    progress(Math.min(1, (i + chunkSize) / file.size));
  }
  return hasher.digest();
}
type Reply = {
  id?: string;
  resume?: boolean;
  done?: boolean;
  duplicate?: boolean;
  offset?: number;
};
export async function send(
  file: File,
  metadata:
    | {
        width: number;
        height: number;
        date: string;
        duration?: number;
        vault: boolean;
        hash: string;
      }
    | { hash: string; vault: false },
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const start = await post<Reply>(
    {
      type: "upload",
      file: {
        ...metadata,
        name: file.name,
        mime: file.type,
        size: file.size,
        modified: file.lastModified
          ? new Date(file.lastModified).toISOString()
          : undefined,
      },
    },
    signal,
  );
  if (start.done) return start;
  if (!start.id) throw Error("Could not start upload.");
  const path = "/upload/" + start.id;
  let offset = 0,
    probe = start.resume,
    attempts = 0;
  try {
    while (offset <= file.size) {
      signal.throwIfAborted();
      const end = Math.min(file.size, offset + chunkSize);
      try {
        const reply = await request<Reply>(
          path,
          probe || offset === file.size
            ? { method: "POST", signal }
            : {
                method: "PUT",
                body: file.slice(offset, end, "application/octet-stream"),
                headers: { "X-Upload-Offset": String(offset) },
                signal,
              },
        );
        if (reply.done) return reply;
        if (reply.offset === undefined || (!probe && reply.offset <= offset))
          throw Error("No progress. Retry to resume.");
        if (reply.offset > offset) attempts = 0;
        offset = reply.offset;
        probe = false;
        progress(offset / file.size);
      } catch (e) {
        if (
          signal.aborted ||
          ++attempts > 3 ||
          (e instanceof RequestError &&
            ![429, 500, 502, 503, 504].includes(e.status))
        )
          throw e;
        const delay = Math.max(
          2 ** attempts,
          e instanceof RequestError ? e.retryAfter : 0,
        );
        if (delay > 15) throw e;
        await new Promise((resolve) =>
          setTimeout(resolve, delay * 1000 + Math.random() * 400),
        );
        probe = true;
      }
    }
    throw Error("Invalid upload progress.");
  } finally {
    if (signal.aborted)
      await request(path, { method: "DELETE", keepalive: true }).catch(
        () => {},
      );
  }
}
