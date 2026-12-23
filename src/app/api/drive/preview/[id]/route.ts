import {
  access,
  DriveError,
  fail,
  requireOwner,
} from "@/server/drive/security";
import { drive } from "@/server/drive/google";
import { thumbnail } from "@/server/drive/delivery";

// Picker candidates have no shared memory record yet.
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const s = await access();
    await requireOwner(s);
    const { id } = await ctx.params;
    if (!/^[A-Za-z0-9_-]{3,200}$/.test(id))
      throw new DriveError("Invalid file.", 400);
    const visible = await s.db.rpc("candidate_visible", { file_in: id });
    if (visible.error || !visible.data)
      throw new DriveError("Preview unavailable.", 404);
    return await thumbnail(await drive(s), id);
  } catch (error) {
    return fail(error);
  }
}
