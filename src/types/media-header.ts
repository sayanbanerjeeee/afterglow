// Only the first 80 bytes are needed. Run the same checks in the browser and
// on the server, where the browser's declared MIME type is untrusted.
export function imageType(bytes: Uint8Array) {
  const head = String.fromCharCode(...bytes.subarray(0, 80));
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (/^GIF8[79]a/.test(head)) return "image/gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP")
    return "image/webp";
  if (head.slice(4, 8) === "ftyp") {
    const end = Math.min(
      head.length,
      new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(0),
    );
    for (let i = 8; i + 4 <= end; i += 4) {
      if (i !== 12 && ["avif", "avis"].includes(head.slice(i, i + 4)))
        return "image/avif";
    }
  }
}
