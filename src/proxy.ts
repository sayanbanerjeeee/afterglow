import { NextRequest, NextResponse } from "next/server";
import { configuration, createClient, identify } from "./server/config";
export async function proxy(request: NextRequest) {
  const config = configuration();
  const response = NextResponse.next({ request });
  response.headers.set("Cache-Control", "private, no-store");
  if (config.mode === "demo" || request.nextUrl.pathname === "/login")
    return response;
  if (config.mode === "connected") {
    const updates = new Map<string, string>();
    let next = response;
    try {
      const db = createClient({
        getAll: () => request.cookies.getAll(),
        setAll: (changes, headers) => {
          for (const c of changes) request.cookies.set(c.name, c.value);
          next = NextResponse.next({ request });
          for (const c of changes) next.cookies.set(c.name, c.value, c.options);
          for (const [name, value] of Object.entries(headers))
            updates.set(name, value);
        },
      });
      if (await identify(db)) {
        updates.forEach((value, key) => next.headers.set(key, value));
        next.headers.set("Cache-Control", "private, no-store");
        return next;
      }
    } catch {
      /* Deny access when verification is unavailable. */
    }
  }
  const denied = request.nextUrl.pathname.startsWith("/api/")
    ? NextResponse.json({ error: "Unauthorised" }, { status: 401 })
    : NextResponse.redirect(new URL("/login", request.url), 303);
  denied.headers.set("Cache-Control", "private, no-store");
  return denied;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico|hall.webp|hall-walk\\.(?:mp4|webp)$).*)"],
};
