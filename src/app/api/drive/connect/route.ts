import { start } from "@/server/drive/oauth";
import { fail } from "@/server/drive/security";
import type { NextRequest } from "next/server";
export async function POST(req: NextRequest) {
  try {
    return await start(req);
  } catch (e) {
    return fail(e);
  }
}
