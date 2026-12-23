import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { z } from "zod";
export function configuration() {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (
    !url &&
    !key &&
    !process.env.AFTERGLOW_ALLOWED_EMAILS &&
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL
  )
    return { mode: "demo" } as const;
  const allowed = (process.env.AFTERGLOW_ALLOWED_EMAILS || "")
    .split(",")
    .map((x) => x.trim().toLowerCase());
  if (
    !url ||
    !URL.canParse(url) ||
    !key?.startsWith("sb_publishable_") ||
    allowed.length !== 2 ||
    new Set(allowed).size !== 2 ||
    allowed.some((x) => !z.email().safeParse(x).success)
  )
    return { mode: "locked" } as const;
  const endpoint = new URL(url);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    (endpoint.protocol !== "https:" &&
      !(
        !process.env.VERCEL &&
        endpoint.protocol === "http:" &&
        ["127.0.0.1", "localhost"].includes(endpoint.hostname)
      ))
  )
    return { mode: "locked" } as const;
  return { mode: "connected", url, key, allowed } as const;
}
export function createClient(cookies: CookieMethodsServer) {
  const config = configuration();
  if (config.mode !== "connected") throw Error("Supabase is unavailable");
  return createServerClient(config.url, config.key, {
    cookies,
    cookieOptions: {
      name: "afterglow-session",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
}
export async function identify(db: ReturnType<typeof createClient>) {
  const config = configuration();
  if (config.mode !== "connected") return null;
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (
    error ||
    !user?.email_confirmed_at ||
    !user.email ||
    !config.allowed.includes(user.email.toLowerCase())
  )
    return null;
  const member = await db
    .from("couple_members")
    .select("couple_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (member.error || !member.data) return null;
  return { db, userId: user.id, coupleId: String(member.data.couple_id) };
}
export type Session = NonNullable<Awaited<ReturnType<typeof identify>>>;
