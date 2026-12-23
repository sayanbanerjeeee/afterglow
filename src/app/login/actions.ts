"use server";
import { redirect } from "next/navigation";
import { configuration, identify } from "@/server/config";
import { serverClient } from "@/server/session";
import { cookies } from "next/headers";
async function endSession(
  db: Awaited<ReturnType<typeof serverClient>>,
  scope: "local" | "global",
) {
  try {
    await db.auth.signOut({ scope });
  } catch {
    // Offline logout must still clear the browser's local session.
  } finally {
    // Also clear chunked local cookies if remote revocation fails.
    const jar = await cookies();
    jar.delete({ name: "afterglow-drive-state", path: "/api/drive" });
    for (const { name } of jar.getAll())
      if (/^afterglow-session(?:-code-verifier)?(?:\.\d+)?$/.test(name))
        jar.delete(name);
  }
}
const invalid = "Unable to sign in. Check your account details and access.";
const sent =
  "If this account has access, check your email for a recovery code.";
export async function authenticate(_: string, form: FormData) {
  const config = configuration();
  if (config.mode !== "connected") return "Authentication is not configured.";
  const mode = form.get("mode"),
    email = String(form.get("email") || "")
      .trim()
      .toLowerCase();
  const password = String(form.get("password") || "");
  if (!config.allowed.includes(email))
    return mode === "request" ? sent : invalid;
  const db = await serverClient(true);
  try {
    if (mode === "request") {
      await db.auth.resetPasswordForEmail(email);
      return sent;
    }
    if (!password || password.length > 256) return invalid;
    if (mode === "reset") {
      const token = String(form.get("code") || "").trim();
      if (!/^\d{6,10}$/.test(token) || password.length < 12)
        return "Use the numeric code from your email and at least 12 password characters.";
      const { error } = await db.auth.verifyOtp({
        email,
        token,
        type: "recovery",
      });
      if (error) return "The code is invalid or expired. Request another code.";
      try {
        if (!(await identify(db))) return invalid;
        const changed = await db.auth.updateUser({ password });
        if (changed.error)
          return "Could not change this password. Request a new code and try a different password.";
      } finally {
        await endSession(db, "global");
      }
      return "Password changed. Sign in with your new password.";
    }
    if (mode !== "login") return invalid;
    const result = await db.auth.signInWithPassword({ email, password });
    if (result.error) return invalid;
    if (!(await identify(db))) {
      await endSession(db, "local");
      return invalid;
    }
  } catch {
    return "The account service is unavailable. Please try again.";
  }
  redirect("/");
}
export async function logout() {
  if (configuration().mode === "connected") {
    const db = await serverClient(true);
    await endSession(db, "local");
  }
  redirect("/login");
}
