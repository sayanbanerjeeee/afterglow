import { session } from "@/server/session";
import { z } from "zod";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const current = await session();
  if (!current || !z.uuid().safeParse(id).success)
    return new Response(null, { status: 404 });
  const { data } = await current.db
    .from("memories")
    .select("thumbnail_ref")
    .eq("id", id)
    .eq("couple_id", current.coupleId)
    .maybeSingle();
  const ref = data?.thumbnail_ref;
  if (!ref?.startsWith("webp:")) return new Response(null, { status: 404 });
  return new Response(Buffer.from(ref.slice(5), "base64"), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
