import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { seal, unseal, admin, fail } from "../src/server/drive/security";
import { Drive, googleError, uploadApi } from "../src/server/drive/google";
import { readFileSync } from "node:fs";
import { metadata, attach, preview } from "../src/server/drive/files";
import {
  begin,
  transfer,
  uploadSpec,
  validHeader,
} from "../src/server/drive/uploads";
import { deliver } from "../src/server/drive/delivery";
import {
  send,
  fingerprint,
  identifyUpload,
} from "../src/components/drive/transfer";
import sharp from "sharp";
import { chunkSize } from "../src/types/drive";
import { sync } from "../src/server/drive/sync";

delete process.env.VERCEL;
Object.assign(process.env, {
  DRIVE_OWNER_SLOT: "1",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
  SUPABASE_SECRET_KEY: "sb_secret_fixture",
  AFTERGLOW_ALLOWED_EMAILS: "one@example.test,two@example.test",
  GOOGLE_CLIENT_ID: randomUUID(),
  GOOGLE_CLIENT_SECRET: randomUUID(),
  GOOGLE_REDIRECT_URI: "http://localhost:3000/api/drive/callback",
  DRIVE_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
});
const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
const s = { coupleId: randomUUID(), userId: randomUUID(), db: admin() };
function fixture() {
  return new Drive(
    {
      user_id: s.userId,
      couple_id: s.coupleId,
      folder_id: "root",
      folders: {
        root: "root",
        Photos: "photos",
        Videos: "videos",
        Vault: "vault",
      },
      provider_account_id: "account",
      account_email: "owner@example.test",
      page_token: "start",
      revision: randomUUID(),
      sealed_credentials: null,
    },
    { access: "test", refresh: "fixture", expires: Date.now() + 3600000 },
  );
}
const media = {
  drive_file_id: "file",
  drive_name: "Summer & light.mp4",
  mime_type: "video/mp4",
  file_size: 7,
};
const image = {
  id: "photo",
  name: "a.jpg",
  mimeType: "image/jpeg",
  createdTime: "2020-01-01T00:00:00Z",
  modifiedTime: "2021-01-01T00:00:00Z",
  imageMediaMetadata: {
    width: 1200,
    height: 800,
    time: "2019:04:03 10:00:00",
    rotation: 1,
  },
};
test("encrypted sessions are bound to their intended account", () => {
  const encrypted = seal({ token: "example" }, "one");
  assert.deepEqual(unseal(encrypted, "one"), { token: "example" });
  assert.throws(() => unseal(encrypted, "two"));
});
test("metadata honours photo rotation and capture time, validates signatures", () => {
  const info = metadata(image);
  assert.deepEqual(
    [info.width, info.height, info.drive_metadata.capture],
    [800, 1200, "2019-04-03"],
  );
  assert.equal(validHeader("image/jpeg", Buffer.from([255, 216, 255])), true);
  assert.equal(validHeader("image/jpeg", Buffer.from("invalid")), false);
});
test("PNG uploads use actual image bytes and preserve the original", async () => {
  for (const format of ["png", "jpeg", "webp", "gif", "avif"] as const) {
    const bytes = await sharp("public/como.webp")
      .resize(16)
      .toFormat(format)
      .toBuffer();
    const file = new File([new Uint8Array(bytes)], "IMG_4813.PNG", {
      type: "image/png",
      lastModified: 123,
    });
    const original = await identifyUpload(file);
    assert.equal(original.type, "image/" + format);
    assert.equal(original.lastModified, 123);
    assert.equal(
      original.name,
      format === "png"
        ? file.name
        : "IMG_4813." + (format === "jpeg" ? "jpg" : format),
    );
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), bytes);
    assert.equal(validHeader(original.type, bytes), true);
    assert.equal(validHeader("image/png", bytes), format === "png");
  }
  await assert.rejects(
    identifyUpload(
      new File(["not an image"], "bad.png", { type: "image/png" }),
    ),
    /Unrecognized/,
  );
});
test("401 refreshes once and persists encrypted credentials before retry", async () => {
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    if (calls === 1) return new Response(null, { status: 401 });
    if (calls === 2) {
      assert.equal(String(url), "https://oauth2.googleapis.com/token");
      return Response.json({ access_token: "replacement" });
    }
    if (calls === 3) {
      assert.match(String(url), /drive_connections.*revision/);
      assert.ok(!String(init?.body).includes("replacement"));
      return Response.json({ id: "row" });
    }
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer replacement",
    );
    return Response.json({ ok: true });
  };
  const d = fixture();
  assert.deepEqual(await d.json("about"), { ok: true });
  await assert.rejects(
    d.request(new URL("https://example.test/")),
    /Untrusted/,
  );
  assert.equal(calls, 4);
});
test("Drive quota and revoked grants produce actionable responses", async () => {
  const quota = await googleError(
    Response.json(
      { error: { errors: [{ reason: "storageQuotaExceeded" }] } },
      { status: 403 },
    ),
  );
  assert.equal(quota.status, 507);
  assert.equal(
    fail(
      await googleError(
        new Response(null, { status: 429, headers: { "Retry-After": "23" } }),
      ),
    ).headers.get("retry-after"),
    "23",
  );
  globalThis.fetch = async () =>
    Response.json({ error: "invalid_grant" }, { status: 400 });
  await assert.rejects(fixture().token(true), /Reconnect/);
});
test("Drive thumbnail URLs are refreshed after expiry", async () => {
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    if (String(url).includes("fields="))
      return Response.json({
        thumbnailLink: "https://lh3.googleusercontent.com/" + calls,
      });
    if (calls === 2) return new Response(null, { status: 403 });
    return new Response("thumbnail", {
      headers: { "Content-Type": "image/jpeg" },
    });
  };
  const response = await deliver(
    new Request("https://app.test"),
    fixture(),
    media,
    "texture",
  );
  assert.equal(await response.text(), "thumbnail");
  assert.equal(calls, 4);
});
test("video byte ranges, invalid ranges, and original attachment headers", async () => {
  const get = (range: string, variant = "stream") =>
    deliver(
      new Request("https://app.test", {
        headers: range ? { Range: range } : {},
      }),
      fixture(),
      media,
      variant,
    );
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /alt=media/);
    const range = new Headers(init?.headers).get("range");
    if (!range) return new Response(new Uint8Array(7));
    assert.equal(range, "bytes=2-4");
    return new Response(new Uint8Array([2, 3, 4]), {
      status: 206,
      headers: { "Content-Range": "bytes 2-4/7", "Content-Type": "video/mp4" },
    });
  };
  const part = await get("bytes=2-4");
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 2-4/7");
  assert.equal((await part.arrayBuffer()).byteLength, 3);
  assert.equal((await get("bytes=0-1,3-4")).status, 416);
  assert.match(
    (await get("", "download")).headers.get("content-disposition")!,
    /^attachment.*Summer%20%26/,
  );
});
test("resumable relay bounds unframed input and reconciles a 308 probe", async () => {
  const id = randomUUID(),
    d = fixture();
  const job = {
    id,
    mime_type: "image/jpeg",
    file_size: 4,
    sealed_url: seal(
      uploadApi + "?upload_id=fixture",
      "upload:" + s.coupleId + ":" + s.userId + ":" + id,
    ),
  };
  const ranges: string[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("drive_uploads")) {
      assert.ok(String(url).includes(s.userId));
      return Response.json([job]);
    }
    ranges.push(new Headers(init?.headers).get("content-range")!);
    return new Response(null, { status: 308, headers: { Range: "bytes=0-2" } });
  };
  const put = (n: number) =>
    transfer(
      s,
      d,
      id,
      new Request("https://app.test", {
        method: "PUT",
        headers: { "X-Upload-Offset": "0" },
        body: new Uint8Array([255, 216, 255, 0, 0].slice(0, n)),
      }),
    );
  await assert.rejects(put(5), /too large/);
  await assert.rejects(put(3), /interrupted/);
  job.mime_type = "image/png";
  await assert.rejects(put(4), /image\/jpeg.*Reload Afterglow/);
  job.mime_type = "image/jpeg";
  assert.deepEqual(await put(4), { offset: 3 });
  assert.deepEqual(
    await transfer(
      s,
      d,
      id,
      new Request("https://app.test", { method: "POST" }),
    ),
    { offset: 3 },
  );
  assert.deepEqual(ranges, ["bytes 0-3/4", "bytes */4"]);
});
test("browser resumes from confirmed offset and sends unchanged bytes", async () => {
  const bytes = new Uint8Array(chunkSize + 5).fill(43);
  const file = new File([bytes], "test.jpg", { type: "image/jpeg" });
  const signal = new AbortController().signal;
  const hash = await fingerprint(file, signal, () => {});
  assert.equal(hash, createHash("sha256").update(bytes).digest("hex"));
  let count = 0;
  globalThis.fetch = async (_, init) => {
    if (++count === 1) return Response.json({ id: "session", resume: true });
    if (count === 2) {
      assert.equal(init?.method, "POST");
      return Response.json({ offset: chunkSize });
    }
    assert.equal(init?.method, "PUT");
    assert.equal((init?.body as Blob).type, "application/octet-stream");
    assert.deepEqual(
      new Uint8Array(await (init?.body as Blob).arrayBuffer()),
      bytes.slice(chunkSize),
    );
    return Response.json({ done: true });
  };
  assert.ok(
    (
      await send(
        file,
        { width: 1, height: 1, hash, vault: false, date: "2025-01-01" },
        signal,
        () => {},
      )
    ).done,
  );
  assert.equal(count, 3);
});
test("incremental sync preserves a personal title and handles removal and trash before advancing", async () => {
  const changes = [
    { fileId: "photo", file: image },
    { fileId: "gone", removed: true },
    { fileId: "bin", file: { ...image, trashed: true } },
  ];
  const writes: Record<string, unknown>[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("changes?"))
      return Response.json({ changes, newStartPageToken: "next" });
    if (init?.method === "PATCH") {
      writes.push(JSON.parse(String(init.body)));
      return Response.json({ id: "row" });
    }
    return Response.json(
      changes.map(({ fileId }) => ({
        id: randomUUID(),
        drive_file_id: fileId,
        drive_name: "before.jpg",
        title: "Personal",
        capture_date: "2020-01-01",
      })),
    );
  };
  assert.deepEqual(await sync(s, fixture()), { updated: 3, more: false });
  assert.deepEqual(
    writes.slice(0, 3).map((w) => w.drive_status),
    ["ready", "missing", "trashed"],
  );
  assert.equal(writes[0].title, undefined);
  assert.equal(writes[0].drive_name, "a.jpg");
  assert.equal(writes[3].page_token, "next");
});

test("import links an existing file once and uploads preserve bytes through completion", async () => {
  const d = fixture();
  const photo = { ...image, size: "1500" };
  const originals = readFileSync("public/como.webp");
  const hash = createHash("sha256").update(originals).digest("hex");
  const input = uploadSpec.parse({
    name: "como.webp",
    mime: "image/webp",
    size: originals.length,
    hash,
    width: 800,
    height: 600,
    date: "2024-01-01",
    vault: false,
  });
  assert.ok("width" in input);
  for (const invalid of [
    { mime: "text/html" },
    { size: 0 },
    { hash: "bad" },
    { name: "line\nbreak" },
  ])
    assert.equal(uploadSpec.safeParse({ ...input, ...invalid }).success, false);
  let job: Record<string, unknown> | undefined;
  const rows: Record<string, unknown>[] = [];
  let uploaded: Buffer | undefined;
  globalThis.fetch = async (url, init) => {
    const { pathname, searchParams } = new URL(String(url));
    if (pathname.endsWith("/rpc/candidate_visible")) return Response.json(true);
    if (pathname.endsWith("/files/photo")) return Response.json(photo);
    if (pathname.endsWith("/memories")) {
      if (init?.method === "POST") {
        rows.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 201 });
      }
      const field = searchParams.has("drive_file_id")
        ? "drive_file_id"
        : "drive_checksum";
      return Response.json(
        rows.filter((row) => searchParams.get(field) === "eq." + row[field]),
      );
    }
    if (pathname.endsWith("/drive_uploads")) {
      if (init?.method === "POST") job = JSON.parse(String(init.body));
      else if (init?.method === "DELETE") {
        if (searchParams.has("id")) job = undefined;
      } else return Response.json(job ? [job] : []);
      return new Response(null, { status: 204 });
    }
    if (pathname.endsWith("/files/generateIds"))
      return Response.json({ ids: ["allocated"] });
    if (String(url).startsWith(uploadApi + "?")) {
      if (init?.method === "POST")
        return new Response(null, {
          headers: { location: uploadApi + "?upload_id=fixture" },
        });
      uploaded = Buffer.from(init?.body as Uint8Array);
      return Response.json({
        ...photo,
        id: "allocated",
        name: input.name,
        mimeType: input.mime,
        size: String(input.size),
        sha256Checksum: hash,
      });
    }
    throw Error("Unexpected fixture request " + pathname);
  };
  assert.equal((await preview(s, d, [photo.id]))[0].duplicate, false);
  assert.equal(await attach(s, d, photo), "added");
  assert.equal((await preview(s, d, [photo.id]))[0].duplicate, true);
  const stale = await begin(s, d, { ...input, mime: "image/png" });
  const start = await begin(s, d, input);
  assert.ok(start.id);
  assert.notEqual(start.id, stale.id);
  assert.deepEqual(await begin(s, d, input), { id: start.id, resume: true });
  assert.ok(job && !String(job.sealed_url).includes("upload_id="));
  const result = await transfer(
    s,
    d,
    start.id,
    new Request("https://app.example.test/", {
      method: "PUT",
      headers: { "x-upload-offset": "0" },
      body: new Uint8Array(originals),
    }),
  );
  assert.deepEqual(result, {
    done: true,
    duplicate: false,
    offset: input.size,
  });
  assert.deepEqual(uploaded, originals);
  assert.equal(job, undefined);
  assert.deepEqual(await begin(s, d, input), { done: true, duplicate: true });
  assert.deepEqual(
    rows.map((row) => row.drive_file_id),
    ["photo", "allocated"],
  );
});

import { scan, attachAudio } from "../src/server/drive/soundtracks";
import { registry, matchFile } from "../src/types/score";
test("Drive soundtrack scan handles pagination, missing files and out-of-folder mappings", async () => {
  const d = fixture();
  d.row.folders.Soundtracks = "sounds";
  const files = registry.map((t, i) => ({
    id: String(i),
    name: t.title + ".mp3",
    mimeType: "audio/mpeg",
    size: "200",
    parents: ["different"],
  }));
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/files/0")) return Response.json(files[0]);
    assert.match(url.searchParams.get("q") || "", /sounds/);
    return Response.json(
      url.searchParams.has("pageToken")
        ? { files: files.slice(18) }
        : { files: files.slice(0, 18), nextPageToken: "next" },
    );
  };
  const page = await scan(s, d, registry);
  assert.equal(page.files.length, 37);
  assert.deepEqual(
    page.files.map((f) => matchFile(f.name, registry)?.id),
    registry.map((t) => t.id),
  );
  await assert.rejects(attachAudio(s, d, registry[0], "0"), /Soundtracks/);
});
test("private audio preserves Drive range semantics and rejects invalid headers", async () => {
  const d = fixture();
  globalThis.fetch = async (_, init) => {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), "Bearer test");
    assert.equal(headers.get("range"), "bytes=2-4");
    return new Response("abc", {
      status: 206,
      headers: { "content-type": "audio/mpeg", "content-range": "bytes 2-4/7" },
    });
  };
  const r = await deliver(
    new Request("https://example.test", { headers: { range: "bytes=2-4" } }),
    d,
    { ...media, mime_type: "audio/mpeg", drive_name: "track.mp3" },
    "audio",
  );
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 2-4/7");
  assert.match(r.headers.get("cache-control") || "", /private/);
  assert.equal(await r.text(), "abc");
  assert.equal(validHeader("audio/mpeg", Buffer.from("not a song")), false);
  assert.equal(validHeader("audio/mpeg", Buffer.from("ID3")), true);
  assert.equal(validHeader("audio/mp4", Buffer.from("....ftypM4A")), true);
});

test("resumable audio writes only to Soundtracks and can register all 37 fixture headers", async () => {
  const d = fixture();
  d.row.folders.Soundtracks = "sound-folder";
  const bytes = Buffer.alloc(8044);
  bytes.write("RIFF");
  bytes.writeUInt32LE(8036, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24);
  bytes.writeUInt32LE(8000, 28);
  bytes.writeUInt16LE(1, 32);
  bytes.writeUInt16LE(8, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(8000, 40);
  bytes.fill(128, 44);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const input = uploadSpec.parse({
    mime: "audio/wav",
    size: bytes.length,
    name: "fixture.wav",
    hash,
    vault: false,
  });
  assert.ok(!uploadSpec.safeParse({ ...input, vault: true }).success);
  const meta = {
    id: "fixture",
    mimeType: input.mime,
    name: input.name,
    parents: ["sound-folder"],
    size: String(bytes.length),
    sha256Checksum: hash,
  };
  let job: Record<string, unknown> | undefined,
    linked = 0;
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/drive_uploads")) {
      if (init?.method === "POST") job = JSON.parse(String(init.body));
      else if (init?.method === "DELETE") {
        if (u.searchParams.has("id")) job = undefined;
      } else return Response.json(job ? [job] : []);
      return new Response(null, { status: 204 });
    }
    if (u.pathname.endsWith("/files/generateIds"))
      return Response.json({ ids: ["fixture"] });
    if (String(url).startsWith(uploadApi + "?")) {
      if (init?.method === "POST") {
        assert.deepEqual(JSON.parse(String(init.body)).parents, [
          "sound-folder",
        ]);
        return new Response(null, {
          headers: { location: uploadApi + "?upload_id=test" },
        });
      }
      assert.deepEqual(Buffer.from(init?.body as Uint8Array), bytes);
      return Response.json(meta);
    }
    if (u.pathname.endsWith("/soundtracks")) {
      const saved = JSON.parse(String(init?.body));
      assert.equal(saved.metadata.file.duration, 1);
      assert.equal(saved.couple_id, s.coupleId);
      linked++;
      return new Response(null, { status: 201 });
    }
    if (u.pathname.includes("/files/"))
      return u.searchParams.has("alt")
        ? new Response(bytes)
        : Response.json({
            ...meta,
            id: u.pathname.split("/").pop(),
            sha256Checksum: undefined,
          });
    throw Error("Unexpected media write " + u.pathname);
  };
  const start = await begin(s, d, input);
  assert.ok(start.id);
  const uploaded = await transfer(
    s,
    d,
    start.id,
    new Request("https://example.test/", {
      method: "PUT",
      headers: { "x-upload-offset": "0" },
      body: bytes,
    }),
  );
  assert.ok("done" in uploaded && uploaded.done);
  assert.equal(job, undefined);
  for (const t of registry) await attachAudio(s, d, t, t.id);
  assert.equal(linked, 37);
});
