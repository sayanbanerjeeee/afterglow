import type { Drive } from "./google";
import type { FileInfo } from "./files";
import { indiaTime } from "@/types/capture";

// MP4 and QuickTime store creation in mvhd as seconds from 1904 UTC.
// Jump over mdat using its declared size, even when moov follows the movie.
export async function movieTime(
  size: number,
  read: (offset: number) => Promise<Buffer>,
) {
  let offset = 0,
    end = size,
    base = 0,
    bytes = await read(0),
    inMovie = false;
  for (let i = 0, requests = 1; i < 64 && offset + 8 <= end; i++) {
    if (offset - base + 32 > bytes.length && base + bytes.length < end) {
      if (++requests > 4) return;
      base = offset;
      bytes = await read(base);
    }
    const p = offset - base;
    if (p + 8 > bytes.length) return;
    const kind = bytes.toString("ascii", p + 4, p + 8);
    let length = bytes.readUInt32BE(p) || end - offset;
    const header = length === 1 ? 16 : 8;
    if (header === 16) {
      if (p + 16 > bytes.length) return;
      length = Number(bytes.readBigUInt64BE(p + 8));
    }
    if (
      !Number.isSafeInteger(length) ||
      length < header ||
      offset + length > end
    )
      return;
    if (!inMovie && kind === "moov") {
      end = offset + length;
      offset += header;
      inMovie = true;
      continue;
    }
    if (inMovie && kind === "mvhd") {
      const start = p + header,
        version = bytes[start];
      if (version !== 0 && version !== 1) return;
      const needed = version ? 12 : 8;
      if (length < header + needed || start + needed > bytes.length) return;
      const seconds = version
        ? Number(bytes.readBigUInt64BE(start + 4))
        : bytes.readUInt32BE(start + 4);
      const ms = (seconds - 2082844800) * 1000;
      if (ms > 0 && ms <= Date.now() + 86400000) return indiaTime(ms, "video");
      return;
    }
    offset += length;
  }
}

export async function videoTime(d: Drive, f: FileInfo) {
  if (!["video/mp4", "video/quicktime"].includes(f.mimeType) || !Number(f.size))
    return;
  const signal = AbortSignal.timeout(12000);
  try {
    return await movieTime(Number(f.size), async (offset) => {
      const response = await d.request(
        "files/" +
          encodeURIComponent(f.id) +
          "?alt=media&supportsAllDrives=true",
        {
          headers: { Range: "bytes=" + offset + "-" + (offset + 16383) },
          signal,
        },
      );
      const length = Number(response.headers.get("content-length"));
      if (
        response.status !== 206 ||
        !response.headers
          .get("content-range")
          ?.startsWith("bytes " + offset + "-") ||
        length > 16384
      ) {
        await response.body?.cancel();
        throw Error("No bounded range");
      }
      return Buffer.from(await response.arrayBuffer());
    });
  } catch {
    // Missing optional metadata must not interrupt an import.
    return;
  }
}
