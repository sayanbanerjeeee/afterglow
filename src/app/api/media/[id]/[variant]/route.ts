import { z } from "zod";
import { access, DriveError, fail } from "@/server/drive/security";
import { deliver } from "@/server/drive/delivery";
import { drive } from "@/server/drive/google";
import { supported } from "@/server/drive/files";
export const maxDuration = 300;
export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string; variant: string }> },
) {
  try {
    const s = await access();
    const { id, variant } = await ctx.params;
    if (
      !z.uuid().safeParse(id).success ||
      !["thumbnail", "texture", "original", "download", "stream"].includes(
        variant,
      )
    )
      throw new DriveError("Media unavailable.", 404);
    const { data, error } = await s.db
      .from("memories")
      .select(
        "drive_account,drive_file_id,drive_status,drive_name,mime_type,file_size",
      )
      .eq("couple_id", s.coupleId)
      .eq("id", id)
      .maybeSingle();
    if (
      error ||
      !data?.drive_file_id ||
      data.drive_status !== "ready" ||
      !supported(data.mime_type)
    )
      throw new DriveError(
        "Media unavailable. Refresh Drive in Settings.",
        404,
      );
    const d = await drive(s);
    if (data.drive_account !== d.row.provider_account_id)
      throw new DriveError("Wrong storage account.", 403);
    return await deliver(req, d, data, variant);
  } catch (e) {
    return fail(e);
  }
}
