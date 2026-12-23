import "server-only";
import { DriveError, privateHeaders } from "./security";
import type { Drive } from "./google";
export async function thumbnail(d: Drive, id: string) {
  for (let i = 0; i < 2; i++) {
    const info = await d.json<{ thumbnailLink?: string; trashed?: boolean }>(
      "files/" + id + "?supportsAllDrives=true&fields=thumbnailLink,trashed",
    );
    if (info.trashed) throw new DriveError("This file is in Drive trash.", 410);
    if (!info.thumbnailLink) break;
    const res = await d.request(
      new URL(info.thumbnailLink),
      {},
      [401, 403, 404, 410],
    );
    if (!res.ok) {
      await res.body?.cancel();
      continue;
    }
    const type = res.headers.get("content-type")?.split(";")[0] || "";
    if (/^image\/(jpeg|png|webp|gif|avif)$/.test(type))
      return new Response(res.body, {
        headers: { ...privateHeaders, "Content-Type": type },
      });
    await res.body?.cancel();
  }
  throw new DriveError("Google has not produced a thumbnail yet.", 404);
}

type Media = {
  drive_file_id: string;
  drive_name: string;
  mime_type: string;
  file_size: number;
};
export async function deliver(
  req: Request,
  d: Drive,
  data: Media,
  variant: string,
) {
  const file = encodeURIComponent(data.drive_file_id);
  if (variant === "thumbnail" || variant === "texture")
    return await thumbnail(d, file);
  const range = req.headers.get("range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    return new Response(null, {
      status: 416,
      headers: {
        ...privateHeaders,
        "Content-Range": "bytes */" + data.file_size,
      },
    });
  const response = await d.request(
    "files/" + file + "?alt=media&supportsAllDrives=true",
    {
      signal: req.signal,
      headers: {
        "Accept-Encoding": "identity",
        ...(range ? { Range: range } : {}),
      },
    },
    [416],
  );
  const headers = new Headers(privateHeaders);
  for (const k of [
    "accept-ranges",
    "content-range",
    "content-length",
    "last-modified",
    "etag",
  ]) {
    const v = response.headers.get(k);
    if (v) headers.set(k, v);
  }
  if (response.status === 416) {
    await response.body?.cancel();
    headers.delete("content-length");
    if (!headers.has("content-range"))
      headers.set("Content-Range", "bytes */" + data.file_size);
    return new Response(null, { status: 416, headers });
  }
  if (response.headers.has("content-encoding"))
    headers.delete("content-length");
  const type = response.headers.get("content-type")?.split(";")[0];
  if (type && type !== data.mime_type && type !== "application/octet-stream") {
    await response.body?.cancel();
    throw new DriveError("File type changed. Refresh Drive.", 409);
  }
  headers.set("Content-Type", data.mime_type);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
  const name = encodeURIComponent(data.drive_name || "memory").replaceAll(
    "'",
    "%27",
  );
  headers.set(
    "Content-Disposition",
    (variant === "download" ? "attachment" : "inline") +
      "; filename*=UTF-8''" +
      name,
  );
  return new Response(response.body, { status: response.status, headers });
}
