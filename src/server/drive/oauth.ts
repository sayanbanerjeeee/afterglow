import "server-only";
import {
  randomBytes,
  createHash,
  timingSafeEqual,
  randomUUID,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  access,
  requireOwner,
  settings,
  seal,
  unseal,
  admin,
  check,
  privateHeaders,
} from "./security";
import {
  aboutFields,
  api,
  connection,
  binding,
  exchange,
  type About,
  type Folders,
} from "./google";
import { DRIVE_SCOPE, folderType } from "@/types/drive";
const cookie = "afterglow-drive-state";
const nonce = () => randomBytes(32).toString("base64url");
const options = {
  httpOnly: true,
  path: "/api/drive",
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
};
export async function start(request: NextRequest) {
  const s = await access(request);
  await requireOwner(s);
  const c = settings(),
    state = nonce(),
    verifier = nonce();
  const query = new URLSearchParams({
    client_id: c.id,
    redirect_uri: c.redirect,
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "select_account consent",
    include_granted_scopes: "false",
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const response = NextResponse.redirect(
    "https://accounts.google.com/o/oauth2/v2/auth?" + query,
    303,
  );
  response.cookies.set(
    cookie,
    seal(
      { state, verifier, until: Date.now() + 600000 },
      s.coupleId + ":" + s.userId,
    ),
    { ...options, maxAge: 600 },
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
async function setup(token: string, couple: string, expected?: string) {
  async function call<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(api + path, {
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw Error("Google declined setup");
    return r.json();
  }
  const { user } = await call<About>("about?fields=" + aboutFields);
  if (
    !user.permissionId ||
    !user.emailAddress ||
    (expected && expected !== user.permissionId)
  )
    return null;
  async function folder(name: string, parent?: string) {
    const tag = couple + "-" + name;
    const q =
      "trashed = false and mimeType = '" +
      folderType +
      "' and appProperties has { key='afterglowFolder' and value='" +
      tag +
      "' }" +
      (parent ? " and '" + parent + "' in parents" : "");
    const { files } = await call<{ files: { id: string }[] }>(
      "files?" +
        new URLSearchParams({ q, fields: "files(id)", spaces: "drive" }),
    );
    if (files[0]) return files[0].id;
    return (
      await call<{ id: string }>("files?fields=id", {
        name,
        mimeType: folderType,
        parents: parent ? [parent] : undefined,
        appProperties: { afterglowFolder: tag },
      })
    ).id;
  }
  const root = await folder("Afterglow");
  const [Photos, Videos, Vault, Soundtracks] = await Promise.all(
    ["Photos", "Videos", "Vault", "Soundtracks"].map((n) => folder(n, root)),
  );
  const folders: Folders = { root, Photos, Videos, Vault, Soundtracks };
  const { startPageToken } = await call<{ startPageToken: string }>(
    "changes/startPageToken",
  );
  return { user, folders, startPageToken };
}
export async function callback(req: NextRequest) {
  const c = settings();
  function finish(result: string) {
    const response = NextResponse.redirect(
      new URL("/settings/drive?result=" + result, c.origin),
      303,
    );
    response.cookies.set(cookie, "", { ...options, maxAge: 0 });
    for (const [k, v] of Object.entries(privateHeaders))
      response.headers.set(k, v);
    return response;
  }
  try {
    const s = await access();
    await requireOwner(s);
    const { state, verifier, until } = unseal<{
      state: string;
      verifier: string;
      until: number;
    }>(req.cookies.get(cookie)?.value || "", s.coupleId + ":" + s.userId);
    const received = req.nextUrl.searchParams.get("state") || "";
    if (
      until < Date.now() ||
      Buffer.byteLength(received) !== Buffer.byteLength(state) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(received))
    )
      return finish("invalid");
    const code = req.nextUrl.searchParams.get("code");
    if (!code) return finish("cancelled");
    const old = await connection(s);
    const tokens = await exchange({
      code,
      grant_type: "authorization_code",
      code_verifier: verifier,
      redirect_uri: c.redirect,
    });
    if (
      !tokens.refresh ||
      (tokens.scope && !tokens.scope.split(" ").includes(DRIVE_SCOPE))
    )
      return finish("consent");
    const setupResult = await setup(
      tokens.access,
      s.coupleId,
      old?.provider_account_id,
    );
    if (!setupResult) return finish("account");
    const { user, folders, startPageToken } = setupResult;
    const row = {
      couple_id: s.coupleId,
      user_id: s.userId,
      provider_account_id: user.permissionId,
      account_email: user.emailAddress,
      folder_id: folders.root,
      folders,
      page_token: old?.page_token || startPageToken,
      revision: randomUUID(),
      connected_at: new Date().toISOString(),
    };
    const payload = { ...row, sealed_credentials: seal(tokens, binding(row)) };
    const db = admin();
    const write = old
      ? db
          .from("drive_connections")
          .update(payload)
          .eq("couple_id", s.coupleId)
          .eq("revision", old.revision)
      : db.from("drive_connections").insert(payload);
    check((await write.select("id").single()).error);
    check(
      (
        await db
          .from("drive_uploads")
          .delete()
          .eq("couple_id", s.coupleId)
          .neq("revision", row.revision)
      ).error,
    );
    return finish("connected");
  } catch {
    return finish("failed");
  }
}
