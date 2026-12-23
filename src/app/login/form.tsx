"use client";
import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";
import { authenticate } from "./actions";
export default function LoginForm({ locked }: { locked: boolean }) {
  const [mode, setMode] = useState<"login" | "request" | "reset">("login");
  const [message, submit, pending] = useActionState(authenticate, "");
  const [email, setEmail] = useState("");
  return (
    <>
      <h2>
        {mode === "login"
          ? "Welcome back"
          : mode === "request"
            ? "Recover access"
            : "Choose a new password"}
      </h2>
      <p>
        {locked
          ? "Private access is locked until Supabase and both authorised addresses are configured."
          : mode === "login"
            ? "Sign in to your private collection."
            : mode === "request"
              ? "Request a one-time code at your authorised email address."
              : "Enter the code sent to your email."}
      </p>
      <form action={submit}>
        <fieldset disabled={locked || pending}>
          <input type="hidden" name="mode" value={mode} />
          <label>
            Email address
            <input
              required
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          {mode === "reset" && (
            <label>
              Recovery code
              <input
                name="code"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </label>
          )}
          {mode !== "request" && (
            <label>
              {mode === "reset"
                ? "New password · 12 characters minimum"
                : "Password"}
              <input
                key={mode}
                type="password"
                required
                name="password"
                autoComplete={
                  mode === "reset" ? "new-password" : "current-password"
                }
                minLength={mode === "reset" ? 12 : 1}
                maxLength={256}
                placeholder="••••••••••"
              />
            </label>
          )}
          <button className="action">
            {pending
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : mode === "request"
                  ? "Send code"
                  : "Change password"}
            <ArrowRight size={18} />
          </button>
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
      {!locked && (
        <div className="access-links">
          {mode === "request" && (
            <button disabled={pending} onClick={() => setMode("reset")}>
              Enter recovery code
            </button>
          )}
          <button
            disabled={pending}
            onClick={() => setMode(mode === "login" ? "request" : "login")}
          >
            {mode === "login" ? "Forgot password?" : "Back to sign in"}
          </button>
        </div>
      )}
    </>
  );
}
