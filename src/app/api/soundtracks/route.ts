import { z } from "zod";
import {
  access,
  admin,
  check,
  DriveError,
  fail,
  privateHeaders,
} from "@/server/drive/security";
import { drive } from "@/server/drive/google";
import {
  attachAudio,
  catalog,
  saveTrack,
  scan,
} from "@/server/drive/soundtracks";
import {
  available,
  checkCue,
  moods,
  type Cue,
  type Score,
} from "@/types/score";
import type { Session } from "@/server/config";
export const maxDuration = 60;
const json = (value: unknown) =>
  Response.json(value, { headers: privateHeaders });
const unit = z.number().min(0).max(1);
const mood = {
  primary: z.enum(moods),
  secondary: z.array(z.enum(moods)).max(moods.length),
  intensity: unit,
};
const times = {
  start: z.number().nonnegative(),
  end: z.number().positive().nullable(),
};
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const cue = z.object({
  ...times,
  profile: z.object({
    ...mood,
    confidence: unit,
    visual: z.boolean().optional(),
  }),
  track: id.nullable(),
  method: z.enum(["manual", "auto", "mood", "album", "off", "none"]),
  continuous: z.boolean(),
});
const operation = z.discriminatedUnion("type", [
  z.object({ type: z.literal("scan") }),
  z.object({
    type: z.literal("map"),
    id,
    file: z.string().regex(/^[\w-]{3,200}$/),
  }),
  z.object({
    type: z.literal("track"),
    track: z.object({
      ...mood,
      ...times,
      id,
      title: z.string().trim().min(1).max(200),
      artist: z.string().max(512).optional(),
      film: z.string().max(512).optional(),
      gain: z.number().min(0.1).max(2),
      disabled: z.boolean(),
      removed: z.boolean().optional(),
    }),
    unlink: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("save"),
    album: z.boolean(),
    initial: z.boolean(),
    fill: z.boolean().optional(),
    rows: z
      .array(z.object({ id: z.uuid(), cue }))
      .min(1)
      .max(100),
  }),
]);
async function read(s: Session) {
  const score: Score = { tracks: await catalog(s), photos: {}, albums: {} };
  for (let i = 0; ; i += 500) {
    const { data, error } = await s.db
      .from("soundtrack_cues")
      .select(
        "memory_id,album_id,track_id,profile,method,start_seconds,end_seconds,continuous",
      )
      .eq("couple_id", s.coupleId)
      .order("id")
      .range(i, i + 499);
    check(error);
    for (const row of data ?? []) {
      const dest = row.memory_id ? score.photos : score.albums;
      dest[row.memory_id || row.album_id] = {
        track: row.track_id,
        profile: row.profile,
        method: row.method,
        start: row.start_seconds,
        end: row.end_seconds,
        continuous: row.continuous,
      } as Cue;
    }
    if (!data || data.length < 500) return score;
  }
}
export async function GET() {
  try {
    return json(await read(await access()));
  } catch (e) {
    return fail(e);
  }
}
export async function POST(req: Request) {
  try {
    const s = await access(req);
    const parsed = operation.safeParse(await req.json());
    if (!parsed.success)
      throw new DriveError("Check soundtrack details and timestamps.");
    const op = parsed.data;
    const tracks = await catalog(s);
    if (op.type === "scan") return json(await scan(s, await drive(s), tracks));
    if (op.type === "map") {
      const t = tracks.find((t) => t.id === op.id && !t.removed);
      if (!t) throw new DriveError("Unknown track.");
      return json(await attachAudio(s, await drive(s), t, op.file));
    }
    if (op.type === "track") {
      const old = tracks.find((t) => t.id === op.track.id);
      const t = {
        ...op.track,
        skipAuto: !!(op.unlink || op.track.removed || old?.skipAuto),
        file: op.unlink || op.track.removed ? undefined : old?.file,
      };
      if (!checkCue(t.start, t.end, t.file?.duration ?? Infinity))
        throw new DriveError("Check the track duration.");
      return json(await saveTrack(s, t));
    }
    const key = op.album ? "album_id" : "memory_id";
    const { data, error } = await s.db
      .from(op.album ? "albums" : "memories")
      .select("id")
      .eq("couple_id", s.coupleId)
      .in(
        "id",
        op.rows.map((r) => r.id),
      );
    check(error);
    if (data?.length !== op.rows.length)
      throw new DriveError("This memory or album is unavailable.", 403);
    const rows = op.rows.map(({ id, cue: c }) => {
      const t = tracks.find((x) => x.id === c.track);
      if (
        c.track &&
        (!t || !available(t) || !checkCue(c.start, c.end, t.file!.duration))
      )
        throw new DriveError(
          "Song unavailable or timestamp outside the recording.",
        );
      return {
        couple_id: s.coupleId,
        [key]: id,
        track_id: c.track,
        profile: c.profile,
        method: c.method,
        start_seconds: c.start,
        end_seconds: c.end,
        continuous: c.continuous,
        updated_at: new Date().toISOString(),
      };
    });
    if (op.fill) {
      if (op.album || rows.some((r) => !["auto", "mood"].includes(r.method)))
        throw new DriveError("Invalid automatic assignment.");
      for (let i = 0; i < rows.length; i += 8) {
        await Promise.all(
          rows.slice(i, i + 8).map(async (row) => {
            check(
              (
                await admin()
                  .from("soundtrack_cues")
                  .update({
                    profile: row.profile,
                    track_id: row.track_id,
                    start_seconds: row.start_seconds,
                    end_seconds: row.end_seconds,
                    updated_at: row.updated_at,
                  })
                  .eq("couple_id", s.coupleId)
                  .eq("memory_id", row[key])
                  .eq("method", row.method)
                  .is("track_id", null)
              ).error,
            );
          }),
        );
      }
      return json({ ok: true });
    }
    check(
      (
        await admin()
          .from("soundtrack_cues")
          .upsert(rows, { onConflict: key, ignoreDuplicates: op.initial })
      ).error,
    );
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
