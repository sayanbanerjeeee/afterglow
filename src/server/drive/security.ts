import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { configuration, type Session } from "../config";
import { session } from "../session";
export class DriveError extends Error {
  constructor(
    message: string,
    public status = 400,
    public retryAfter?: number,
  ) {
    super(message);
  }
}
export function settings() {
  const id = process.env.GOOGLE_CLIENT_ID,
    secret = process.env.GOOGLE_CLIENT_SECRET,
    redirect = process.env.GOOGLE_REDIRECT_URI;
  const key = Buffer.from(process.env.DRIVE_ENCRYPTION_KEY || "", "base64");
  const service = process.env.SUPABASE_SECRET_KEY;
  if (
    !id ||
    !secret ||
    !redirect ||
    !URL.canParse(redirect) ||
    redirect !== new URL(redirect).origin + "/api/drive/callback" ||
    !["1", "2"].includes(process.env.DRIVE_OWNER_SLOT || "1") ||
    key.length !== 32 ||
    !service?.startsWith("sb_secret_")
  )
    throw new DriveError("Drive configuration is incomplete.", 503);
  const origin = new URL(redirect).origin;
  const callback = new URL(redirect);
  if (
    callback.protocol !== "https:" &&
    (callback.protocol !== "http:" ||
      process.env.VERCEL ||
      !["localhost", "127.0.0.1"].includes(callback.hostname))
  )
    throw new DriveError("Use HTTPS for Google Drive.", 503);
  return { id, secret, redirect, key, origin, service };
}
export function admin() {
  const cfg = configuration();
  if (cfg.mode !== "connected") throw new DriveError("Sign in first.", 401);
  return createClient(cfg.url, settings().service, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }),
    },
  });
}
export function seal(data: unknown, binding: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", settings().key, iv);
  cipher.setAAD(Buffer.from(binding));
  const bytes = Buffer.concat([
    cipher.update(JSON.stringify(data), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64url");
}
export function unseal<T>(value: string, binding: string): T {
  const bytes = Buffer.from(value, "base64url"),
    cipher = createDecipheriv(
      "aes-256-gcm",
      settings().key,
      bytes.subarray(0, 12),
    );
  cipher.setAAD(Buffer.from(binding));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([
      cipher.update(bytes.subarray(28)),
      cipher.final(),
    ]).toString(),
  );
}
export async function access(request?: Request) {
  const s = await session();
  if (!s) throw new DriveError("Sign in again.", 401);
  if (
    request &&
    request.method !== "GET" &&
    request.headers.get("origin") !== settings().origin
  )
    throw new DriveError("Invalid request origin.", 403);
  return s;
}
export async function isOwner(s: Session) {
  const { data, error } = await s.db
    .from("couple_members")
    .select("slot")
    .eq("couple_id", s.coupleId)
    .eq("user_id", s.userId)
    .single();
  if (error) throw new DriveError("Could not verify membership.", 403);
  return data.slot === (process.env.DRIVE_OWNER_SLOT === "2" ? 2 : 1);
}
export async function requireOwner(s: Session) {
  if (!(await isOwner(s)))
    throw new DriveError("Only the designated Drive owner can do this.", 403);
}
export function check(error: unknown) {
  if (error)
    throw new DriveError(
      "Database update unavailable. Check the Drive migration and retry.",
      503,
    );
}
export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
export function fail(error: unknown) {
  const e =
    error instanceof DriveError
      ? error
      : new DriveError("Drive is unavailable. Please retry.", 503);
  return Response.json(
    { error: e.message },
    {
      status: e.status,
      headers: {
        ...privateHeaders,
        ...(e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {}),
      },
    },
  );
}
