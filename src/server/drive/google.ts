import "server-only";
import { admin, check, DriveError, seal, settings, unseal } from "./security";
import type { Session } from "../config";
export type Folders = {
  root: string;
  Photos: string;
  Videos: string;
  Vault: string;
  Soundtracks?: string;
};
export type Connection = {
  folder_id: string;
  user_id: string;
  couple_id: string;
  provider_account_id: string;
  account_email: string;
  sealed_credentials: string | null;
  revision: string;
  folders: Folders;
  page_token: string | null;
  last_sync?: string;
};
type Credentials = { refresh: string; access: string; expires: number };
export const api = "https://www.googleapis.com/drive/v3/";
export const uploadApi = "https://www.googleapis.com/upload/drive/v3/files";
export const aboutFields =
  "user(emailAddress,permissionId),storageQuota(usage,limit)";
export type About = {
  user: { permissionId: string; emailAddress: string };
  storageQuota?: { usage: string; limit?: string };
};
export async function connection(s: Session): Promise<Connection | null> {
  const { data, error } = await admin()
    .from("drive_connections")
    .select("*")
    .eq("couple_id", s.coupleId)
    .maybeSingle();
  check(error);
  return data;
}
export function binding(
  row: Pick<Connection, "couple_id" | "provider_account_id">,
) {
  return "drive:" + row.couple_id + ":" + row.provider_account_id;
}
export async function exchange(fields: Record<string, string>) {
  const { id, secret } = settings();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      ...fields,
      client_id: id,
      client_secret: secret,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json();
  if (json.error === "invalid_grant")
    throw new DriveError(
      "Google access expired or was revoked. Reconnect Drive.",
      401,
    );
  if (!res.ok || !json.access_token)
    throw new DriveError(
      "Google authentication failed. Verify the OAuth configuration.",
      503,
    );
  return {
    access: String(json.access_token),
    refresh: json.refresh_token as string | undefined,
    expires: Date.now() + Number(json.expires_in ?? 3600) * 1000,
    scope: json.scope as string | undefined,
  };
}
export async function googleError(res: Response) {
  const json = await res.json().catch(() => null);
  const reason = json?.error?.errors?.[0]?.reason;
  if (reason === "storageQuotaExceeded")
    return new DriveError(
      "Google Drive is full. Free some storage before retrying.",
      507,
    );
  if (
    res.status === 429 ||
    [
      "rateLimitExceeded",
      "userRateLimitExceeded",
      "downloadQuotaExceeded",
      "dailyLimitExceeded",
    ].includes(reason)
  )
    return new DriveError(
      "Google Drive quota reached. Try again later.",
      429,
      Number(res.headers.get("retry-after")) || 30,
    );
  if (res.status === 404 || res.status === 410)
    return new DriveError("File missing or access removed.", res.status);
  if (res.status === 401) return new DriveError("Reconnect Google Drive.", 401);
  if (res.status === 403)
    return new DriveError(
      "Google denied access to this file. Check sharing or reconnect.",
      403,
    );
  if (res.status === 416) return new DriveError("Invalid media range.", 416);
  return new DriveError(
    "Google Drive could not complete the request.",
    res.status >= 500 ? 503 : 400,
  );
}
export class Drive {
  constructor(
    public row: Connection,
    private tokens: Credentials,
  ) {}
  async token(force = false) {
    if (force || this.tokens.expires < Date.now() + 90000) {
      const fresh = await exchange({
        grant_type: "refresh_token",
        refresh_token: this.tokens.refresh,
      });
      this.tokens = { ...fresh, refresh: fresh.refresh || this.tokens.refresh };
      const { error } = await admin()
        .from("drive_connections")
        .update({ sealed_credentials: seal(this.tokens, binding(this.row)) })
        .eq("couple_id", this.row.couple_id)
        .eq("revision", this.row.revision)
        .select("id")
        .single();
      check(error);
    }
    return this.tokens.access;
  }
  async request(
    path: string | URL,
    init: RequestInit = {},
    allowed: number[] = [],
    redirects = 0,
  ): Promise<Response> {
    const url = typeof path === "string" ? new URL(api + path) : path;
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !(
        url.hostname === "www.googleapis.com" ||
        url.hostname === "content.googleapis.com" ||
        url.hostname.endsWith(".googleusercontent.com") ||
        url.hostname.endsWith(".ggpht.com")
      )
    )
      throw new DriveError("Untrusted Google endpoint.");
    for (let n = 0; ; n++) {
      const headers = new Headers(init.headers);
      headers.set("Authorization", "Bearer " + (await this.token(n === 1)));
      const res = await fetch(url, {
        ...init,
        headers,
        redirect: "manual",
        cache: "no-store",
        signal: init.signal ?? AbortSignal.timeout(30000),
      });
      if (res.status === 401 && !n) {
        await res.body?.cancel();
        continue;
      }
      if (res.ok || allowed.includes(res.status)) return res;
      // Recheck the destination before forwarding credentials. Never follow
      // a resumable PUT's 308 progress response.
      if (
        (init.method ?? "GET") === "GET" &&
        redirects < 3 &&
        [301, 302, 303, 307, 308].includes(res.status) &&
        res.headers.has("location")
      ) {
        await res.body?.cancel();
        return this.request(
          new URL(res.headers.get("location")!, url),
          init,
          allowed,
          redirects + 1,
        );
      }
      throw await googleError(res);
    }
  }
  async json<T>(path: string, init?: RequestInit): Promise<T> {
    return (await this.request(path, init)).json();
  }
}
export async function drive(s: Session, existing?: Connection) {
  const row = existing ?? (await connection(s));
  if (!row?.sealed_credentials)
    throw new DriveError("Connect Google Drive in Settings first.", 409);
  return new Drive(
    row,
    unseal<Credentials>(row.sealed_credentials, binding(row)),
  );
}
export async function disconnect(s: Session) {
  const row = await connection(s);
  if (!row?.sealed_credentials) return true;
  const { refresh } = unseal<Credentials>(row.sealed_credentials, binding(row));
  const db = admin();
  const { error } = await db
    .from("drive_connections")
    .update({ sealed_credentials: null, revision: crypto.randomUUID() })
    .eq("couple_id", s.coupleId)
    .eq("revision", row.revision)
    .select("id")
    .single();
  check(error);
  await db.from("drive_uploads").delete().eq("couple_id", s.coupleId);
  try {
    const res = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      body: new URLSearchParams({ token: refresh }),
      signal: AbortSignal.timeout(12000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
