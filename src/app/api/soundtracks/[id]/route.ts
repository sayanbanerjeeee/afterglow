import {
  access,
  admin,
  check,
  DriveError,
  fail,
} from "@/server/drive/security";
import { drive } from "@/server/drive/google";
import { deliver } from "@/server/drive/delivery";
import { coverArt } from "@/server/drive/soundtracks";
import { available, type Track } from "@/types/score";
export const maxDuration = 60;
export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const s = await access();
    const { id } = await ctx.params;
    const [{ data, error }, storage] = await Promise.all([
      admin()
        .from("soundtracks")
        .select("metadata")
        .eq("couple_id", s.coupleId)
        .eq("id", id)
        .maybeSingle(),
      drive(s),
    ]);
    check(error);
    const t = data?.metadata as Track | undefined;
    if (!t || !available(t) || !t.file)
      throw new DriveError("Recording unavailable.", 404);
    if (new URL(req.url).searchParams.has("artwork") && t.file.artwork)
      return await coverArt(s, storage, t.file.id);
    return await deliver(
      req,
      storage,
      {
        drive_file_id: t.file.id,
        drive_name: t.file.name,
        mime_type: t.file.mime,
        file_size: t.file.size,
      },
      "audio",
    );
  } catch (e) {
    return fail(e);
  }
}
