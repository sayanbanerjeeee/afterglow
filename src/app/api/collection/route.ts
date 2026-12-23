import { session } from "@/server/session";
import { loadLibrary } from "@/server/services/collection";

const headers = { "Cache-Control": "private, no-store" };

// A long upload can outlive a deployment. Reads must not depend on the
// Server Action identifier embedded in the tab that started the upload.
export async function GET() {
  try {
    const current = await session();
    if (!current) return new Response(null, { status: 401, headers });
    return Response.json(await loadLibrary(current), { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
