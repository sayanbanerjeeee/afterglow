import { z } from "zod";
import {
  access,
  DriveError,
  fail,
  isOwner,
  privateHeaders,
  requireOwner,
  settings,
} from "@/server/drive/security";
import {
  drive,
  disconnect,
  connection,
  aboutFields,
  type About,
} from "@/server/drive/google";
import { begin, uploadSpec } from "@/server/drive/uploads";
import { file, attach, preview, children, trash } from "@/server/drive/files";
import { sync } from "@/server/drive/sync";
import type { DriveStatus } from "@/types/drive";
export const maxDuration = 60;
function json(value: unknown) {
  return Response.json(value, { headers: privateHeaders });
}
export async function GET() {
  try {
    const s = await access();
    const owner = await isOwner(s);
    let config;
    try {
      config = settings();
    } catch {
      return json({ configured: false, owner, connected: false });
    }
    const row = await connection(s);
    const status: DriveStatus = {
      owner,
      configured: true,
      connected: !!row?.sealed_credentials,
      email: row?.account_email,
      lastSync: row?.last_sync,
      root: row?.folder_id,
    };
    if (status.connected) {
      try {
        const d = await drive(s, row!);
        const { storageQuota } = await d.json<About>(
          "about?fields=" + aboutFields,
        );
        status.usage = storageQuota?.usage;
        status.limit = storageQuota?.limit;
        const key = process.env.GOOGLE_PICKER_KEY,
          project = process.env.GOOGLE_PROJECT_NUMBER;
        if (owner && key && project)
          status.picker = { key, project, clientId: config.id };
      } catch (e) {
        status.error =
          e instanceof DriveError ? e.message : "Unable to reach Google Drive.";
      }
    }
    return json(status);
  } catch (e) {
    return fail(e);
  }
}
const id = z.string().regex(/^[A-Za-z0-9_-]{3,200}$/);
const operation = z.discriminatedUnion("type", [
  z.object({ type: z.literal("upload"), file: uploadSpec }),
  z.object({
    type: z.literal("sync"),
    after: z.union([z.literal(""), z.uuid()]).optional(),
  }),
  z.object({ type: z.literal("disconnect") }),
  z.object({ type: z.literal("preview"), ids: z.array(id).min(1).max(8) }),
  z.object({
    type: z.literal("children"),
    id,
    page: z.string().max(4096).optional(),
  }),
  z.object({ type: z.literal("import"), id }),
  z.object({ type: z.literal("trash"), id: z.uuid() }),
]);
export async function POST(req: Request) {
  try {
    const s = await access(req);
    const parsed = operation.safeParse(await req.json());
    if (!parsed.success)
      throw new DriveError("Invalid Drive request. Check the file and retry.");
    const op = parsed.data;
    if (op.type !== "sync" && op.type !== "upload") await requireOwner(s);
    if (op.type === "disconnect") return json({ revoked: await disconnect(s) });
    const d = await drive(s);
    switch (op.type) {
      case "upload":
        return json(await begin(s, d, op.file));
      case "sync":
        return json(await sync(s, d, op.after));
      case "preview":
        return json(await preview(s, d, op.ids));
      case "children":
        return json(await children(d, op.id, op.page));
      case "import":
        return json({ result: await attach(s, d, await file(d, op.id)) });
      case "trash":
        await trash(s, d, op.id);
        return json({ removed: true });
    }
  } catch (e) {
    return fail(e);
  }
}
