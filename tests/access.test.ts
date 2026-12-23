import { test } from "node:test";
import assert from "node:assert/strict";
import { configuration } from "../src/server/config";
import { settings } from "../src/server/drive/security";

// Node runs each test file in an isolated process. Never use developer credentials.
const env: NodeJS.ProcessEnv = process.env;
for (const name of [
  "VERCEL",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "AFTERGLOW_ALLOWED_EMAILS",
])
  delete env[name];

test("only unconfigured local development permits demo mode", () => {
  Object.assign(env, { NODE_ENV: "production" });
  assert.equal(configuration().mode, "locked");
  Object.assign(env, { NODE_ENV: "development", VERCEL: "1" });
  assert.equal(configuration().mode, "locked");
  delete env.VERCEL;
  assert.equal(configuration().mode, "demo");
  env.SUPABASE_URL = "https://db.example.test";
  assert.equal(configuration().mode, "locked");
  env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
  env.AFTERGLOW_ALLOWED_EMAILS = "one@example.test,ONE@example.test";
  assert.equal(configuration().mode, "locked");
  env.AFTERGLOW_ALLOWED_EMAILS = "one@example.test,two@example.test";
  assert.equal(configuration().mode, "connected");
  env.VERCEL = "1";
  for (const url of [
    "http://localhost:54321",
    "http://db.example.test",
    "https://user@db.example.test",
  ]) {
    env.SUPABASE_URL = url;
    assert.equal(configuration().mode, "locked");
  }
});
test("hosted Drive requires an exact HTTPS callback and a valid membership slot", () => {
  const redirect = "https://app.example.test/api/drive/callback";
  Object.assign(env, {
    VERCEL: "1",
    GOOGLE_CLIENT_ID: "fixture",
    GOOGLE_CLIENT_SECRET: "fixture",
    SUPABASE_SECRET_KEY: "sb_secret_fixture",
    DRIVE_OWNER_SLOT: "2",
    DRIVE_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
  });
  for (const value of [
    "http://localhost:3000/api/drive/callback",
    redirect + "/",
    redirect + "?x=1",
    redirect + "#x",
    redirect.replace("//", "//user@"),
  ]) {
    env.GOOGLE_REDIRECT_URI = value;
    assert.throws(settings);
  }
  env.GOOGLE_REDIRECT_URI = redirect;
  assert.equal(settings().origin, "https://app.example.test");
  env.DRIVE_OWNER_SLOT = "3";
  assert.throws(settings);
});
