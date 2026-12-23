import { z } from "zod";
import {
  access,
  DriveError,
  fail,
  privateHeaders,
} from "@/server/drive/security";
import { drive } from "@/server/drive/google";
import { transfer } from "@/server/drive/uploads";
export const maxDuration = 60;
async function handle(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const s = await access(req);
    const { id } = await ctx.params;
    if (!z.uuid().safeParse(id).success)
      throw new DriveError("Invalid upload.");
    return Response.json(await transfer(s, await drive(s), id, req), {
      headers: privateHeaders,
    });
  } catch (e) {
    return fail(e);
  }
}
export { handle as POST, handle as PUT, handle as DELETE };
