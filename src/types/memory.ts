export type Note = {
  id?: string;
  authorId?: string;
  author: string;
  text: string;
};
export type Memory = {
  id: string;
  title: string;
  date: string;
  time?: string;
  timeSource?: import("./capture").Stamp["source"];
  location: string;
  image: string;
  thumbnail?: string;
  texture?: string;
  download?: string;
  driveStatus?: string;
  checksum?: string;
  video?: string;
  isVideo?: boolean;
  previewOnly?: boolean;
  vault?: boolean;
  filename?: string;
  ratio: number;
  caption: string;
  story: string;
  tags: string[];
  author: string;
  notes: Note[];
};
export type Album = {
  id: string;
  title: string;
  description: string;
  ids: string[];
  cover?: string;
};
export type Collection = { memories: Memory[]; albums: Album[] };
const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
export function byCapture(a: Memory, b: Memory) {
  return (
    a.date.localeCompare(b.date) ||
    (a.time ?? "").localeCompare(b.time ?? "") ||
    byName.compare(a.filename || a.title, b.filename || b.title) ||
    a.id.localeCompare(b.id)
  );
}
export function displayTitle(item: Pick<Memory, "title" | "filename">) {
  const title = item.title.trim();
  if (
    title === item.filename ||
    /\.(?:png|jpe?g|heic|heif|webp|gif|avif|mp4|mov|webm|m4v)$/i.test(title) ||
    /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(title)
  ) return "";
  return title;
}

export function timeLabel(item: Memory) {
  if (!item.time) return "Time unknown";
  const label = {
    drive: "Drive",
    modified: "Modified",
    filename: "Filename",
    video: "",
    camera: "",
  }[item.timeSource ?? "camera"];
  return [label, item.time].filter(Boolean).join(" · ");
}
export function matches(m: Memory, query: string) {
  return [m.title, m.location, m.caption, m.story, m.date, ...m.tags]
    .join(" ")
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}
export function dateLabel(date: string, format = "en-GB") {
  if (format === "iso") return date;
  return new Date(date + "T00:00:00Z").toLocaleDateString(format, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
