export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const mediaTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const;
export const folderType = "application/vnd.google-apps.folder";
export const chunkSize = 2 * 1024 * 1024;
export type DriveStatus = {
  configured: boolean;
  owner: boolean;
  connected: boolean;
  email?: string;
  lastSync?: string;
  root?: string;
  error?: string;
  usage?: string;
  limit?: string;
  picker?: { key: string; clientId: string; project: string };
};
export type Candidate = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  duplicate?: boolean;
  problem?: string;
  date?: string;
};
export function sizeLabel(value?: number | string) {
  if (!value) return "—";
  const bytes = Number(value);
  const index = Math.min(
    4,
    Math.max(0, Math.floor(Math.log(bytes) / Math.log(1024)) || 0),
  );
  return (
    (bytes / 1024 ** index).toFixed(index ? 1 : 0) +
    " " +
    ["B", "KB", "MB", "GB", "TB"][index]
  );
}
