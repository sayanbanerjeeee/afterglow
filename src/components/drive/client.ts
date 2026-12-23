export class RequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter: number,
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch("/api/drive" + path, { cache: "no-store", ...init });
  if (
    res.redirected ||
    !res.headers.get("content-type")?.includes("application/json")
  )
    throw new RequestError(
      "Sign in again or check the connection.",
      res.status,
      0,
    );
  const body = await res.json();
  if (!res.ok)
    throw new RequestError(
      body.error || "Drive request failed",
      res.status,
      Number(res.headers.get("retry-after")) || 0,
    );
  return body;
}
export function post<T>(data: unknown, signal?: AbortSignal) {
  return request<T>("", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Please try again.";
}
