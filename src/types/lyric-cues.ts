import timings from "./lyric-times.json";
import {
  available,
  makeCue,
  recommend,
  type Feeling,
  type Profile,
  type Track,
} from "./score";

// LRCLIB source IDs identify the timed versions. Only line times and
// themes are bundled. No lyrics or requests to a lyrics service at runtime.
type Timing = { duration: number; lines: Partial<Record<Feeling, number[]>> };
const library: Record<string, Timing> = timings;
const themes: Partial<Record<Feeling, Feeling>> = {
  Butterflies: "Romantic",
  Playful: "Happy",
  Adventurous: "Happy",
  Dreamy: "Peaceful",
  Emotional: "Intimate",
  Longing: "Nostalgic",
  Bittersweet: "Nostalgic",
};

function lines(track: Track, mood: Feeling) {
  const entry = library[track.id];
  if (
    !track.file ||
    !entry ||
    Math.abs(track.file.duration - entry.duration) > 2
  )
    return [];
  return entry.lines[themes[mood] ?? mood] ?? [];
}

export function lyricCue(
  id: string,
  profile: Profile,
  tracks: Track[],
  recent: string[] = [],
  liked: string[] = [],
  avoid?: string,
  current?: string,
) {
  const pool = tracks.filter(available);
  const matches = pool.filter(
    (t) =>
      lines(t, profile.primary).length &&
      (t.primary === profile.primary || t.secondary.includes(profile.primary)),
  );
  const existing = matches.find((t) => t.id === current);
  const track =
    existing ??
    recommend(
      id,
      profile,
      matches.length ? matches : pool,
      recent,
      liked,
      avoid,
    );
  const cue = makeCue(profile, track);
  if (!track || track.start || track.end !== null) return cue;
  for (const mood of [
    profile.primary,
    ...profile.secondary,
    track.primary,
    ...track.secondary,
  ]) {
    const points = lines(track, mood);
    if (!points.length) continue;
    // Stable variation between photos with the same mood. Leave a short
    // lead-in for the attack of the first syllable and the opening fade.
    const seed = Array.from(id).reduce(
      (h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0,
      2166136261,
    );
    cue.start = Math.max(0, Math.floor(points[seed % points.length] - 0.5));
    break;
  }
  return cue;
}
