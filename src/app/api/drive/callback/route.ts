import { callback } from "@/server/drive/oauth";
import { fail } from "@/server/drive/security";
import type { NextRequest } from "next/server";
export async function GET(req: NextRequest) {
  try {
    return await callback(req);
  } catch (e) {
    return fail(e);
  }
}
