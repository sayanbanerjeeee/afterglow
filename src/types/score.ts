import type { Album, Memory } from "./memory";
export const moods = [
  "Romantic",
  "Happy",
  "Playful",
  "Peaceful",
  "Intimate",
  "Nostalgic",
  "Bittersweet",
  "Emotional",
  "Dreamy",
  "Adventurous",
  "Longing",
  "Comforting",
  "Butterflies",
] as const;
export type Feeling = (typeof moods)[number];
export type Profile = {
  visual?: boolean;
  primary: Feeling;
  secondary: Feeling[];
  confidence: number;
  intensity: number;
};
export type Cue = {
  track: string | null;
  start: number;
  end: number | null;
  profile: Profile;
  method: "auto" | "manual" | "mood" | "off" | "none" | "album";
  continuous: boolean;
};
export type Track = {
  id: string;
  title: string;
  artist?: string;
  film?: string;
  primary: Feeling;
  secondary: Feeling[];
  intensity: number;
  gain: number;
  start: number;
  end: number | null;
  disabled: boolean;
  removed?: boolean;
  skipAuto?: boolean;
  file?: AudioFile;
};
export type AudioFile = {
  id: string;
  name: string;
  mime: string;
  size: number;
  hash?: string;
  duration: number;
  artwork?: boolean;
  missing?: boolean;
  modified?: string;
};
export type Score = {
  tracks: Track[];
  photos: Record<string, Cue>;
  albums: Record<string, Cue>;
};
export const audioTypes = [
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/flac",
  "audio/webm",
  "audio/x-flac",
  "audio/mp3",
] as const;
const groups: [Feeling, Feeling[], number, string[]][] = [
  [
    "Romantic",
    ["Intimate", "Emotional"],
    0.78,
    [
      "Pal (Jalebi)",
      "Kaabil Hoon",
      "Tenu Sang Rakhna",
      "Enna Sona",
      "Darkhaast",
      "Preet Re",
      "Aakhri Saans",
    ],
  ],
  [
    "Butterflies",
    ["Dreamy", "Playful"],
    0.59,
    [
      "Jeene Laga Hoon",
      "Jaise Mera Tu",
      "Jab Mila Tu",
      "Lae Dooba",
      "Tuu",
      "Tere Do Naina",
      "Meri Banogi Kya",
    ],
  ],
  [
    "Happy",
    ["Playful", "Adventurous"],
    0.9,
    ["Sweetheart", "Khuda Jaane", "Ik Vaari Aa", "Janiye"],
  ],
  [
    "Comforting",
    ["Romantic", "Peaceful"],
    0.52,
    [
      "Aaj Ke Baad",
      "Phir Aur Kya Chahiye",
      "Tu Aashiqui Hai",
      "Itni Si Baat Hain",
      "Tujhko (Cocktail 2)",
      "Kaafi Hai Na",
    ],
  ],
  [
    "Peaceful",
    ["Intimate", "Dreamy"],
    0.31,
    ["Gehra Hua", "Kaahe Mose", "Qayde Se", "Dil Hi Toh Hai", "Theher Ja"],
  ],
  [
    "Nostalgic",
    ["Longing", "Bittersweet", "Emotional"],
    0.66,
    [
      "Daryaa",
      "Khat",
      "Rehbara",
      "Leja",
      "Muskurane (Romantic)",
      "Aa Jao Meri Tamanna",
      "Toota Jo Kabhi Tara",
      "Ishq Di Baajiyaan",
    ],
  ],
];
export function normal(name: string) {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
export const registry: Track[] = groups.flatMap(
  ([primary, secondary, intensity, titles]) =>
    titles.map((title) => ({
      title,
      id: normal(title),
      primary,
      secondary,
      intensity,
      gain: 1,
      start: 0,
      end: null,
      disabled: false,
      film:
        title === "Pal (Jalebi)"
          ? "Jalebi"
          : title === "Tujhko (Cocktail 2)"
            ? "Cocktail 2"
            : undefined,
    })),
);
export const emptyScore: Score = { tracks: registry, photos: {}, albums: {} };
export function matchFile(name: string, tracks: Track[]) {
  const stem = name.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]+/, "");
  const title = stem
    .replace(/^[\w.-]+\.\w+\s+-\s+/i, "")
    .split(/\s+[-–—]\s+/)[0]
    .replace(/\s*\((?:from\s|feat\.\s).*\)$/i, "");
  const keys = new Set([normal(stem), normal(title)]);
  const matches = tracks.filter(
    (t) =>
      !t.removed &&
      (keys.has(normal(t.title)) ||
        keys.has(normal(t.title.replace(/\s*\(.*\)$/, "")))),
  );
  return matches.length === 1 ? matches[0] : undefined;
}
export const available = (t: Track) =>
  !!t.file && !t.disabled && !t.removed && !t.file.missing;
export function checkCue(start: number, end: number | null, duration: number) {
  return (
    Number.isFinite(start) &&
    start >= 0 &&
    start < duration &&
    (end === null || (Number.isFinite(end) && end > start && end <= duration))
  );
}
const words: Record<Feeling, RegExp> = {
  Romantic: /love|romanc|kiss|anniversary|wedding|roses/i,
  Butterflies: /first date|crush|flirt|shy|butterfl|first met/i,
  Happy: /happy|smil|laugh|birthday|celebrat|party|joy/i,
  Playful: /playful|fun|silly|goofy|dance|candid|giggl/i,
  Comforting: /together|comfort|home|family|coffee|our day|companionship/i,
  Peaceful: /peace|quiet|sunset|sleep|calm|relax|evening/i,
  Intimate: /intimate|cuddle|embrace|hug|holding hands|close up/i,
  Nostalgic: /nostalgi|remember|old days|throwback|childhood|years ago/i,
  Bittersweet: /bittersweet|goodbye|farewell|last day/i,
  Emotional: /emotion|cry|tears|heartfelt|proposal/i,
  Dreamy: /dream|stars|moon|twilight|fairy|sunrise/i,
  Adventurous: /adventur|travel|trip|journey|hike|mountain|beach/i,
  Longing: /longing|distance|miss you|apart|waiting/i,
};
export function infer(
  m: Memory,
  albums: Album[],
  visual?: { energy: number; brightness: number; warmth: number },
): Profile {
  const ranked = moods
    .map((primary) => {
      const re = words[primary];
      let points =
        (re.test(m.tags.join(" ")) ? 5 : 0) +
        (re.test([m.title, m.caption, m.story, m.location].join(" ")) ? 3 : 0) +
        (re.test(albums.map((a) => a.title + " " + a.description).join(" "))
          ? 2
          : 0);
      const hour = Number(m.time?.slice(0, 2));
      if (
        primary === "Peaceful" &&
        (hour >= 19 || hour < 6 || (visual && visual.brightness < 0.3))
      )
        points += 1;
      if (visual) {
        if (primary === "Happy" && visual.brightness > 0.59)
          points += 1 + visual.brightness;
        if (primary === "Romantic" && visual.warmth > 0.1)
          points += 1 + visual.warmth;
        if (primary === "Playful" && visual.energy > 0.55)
          points += 1 + visual.energy * 0.6;
        if (primary === "Dreamy" && visual.energy < 0.35) points += 1;
        if (
          primary === "Intimate" &&
          visual.brightness < 0.4 &&
          visual.warmth > 0.065
        )
          points += 1.45;
        if (
          primary === "Nostalgic" &&
          visual.warmth < -0.04 &&
          visual.brightness < 0.54
        )
          points += 1.1;
      }
      if (primary === "Comforting") points += 0.3;
      return { primary, points };
    })
    .sort((a, b) => b.points - a.points);
  const { primary, points } = ranked[0];
  return {
    visual: !!visual,
    primary,
    secondary: ranked
      .slice(1, 4)
      .filter((x) => x.points >= 1)
      .map((x) => x.primary),
    confidence: Math.min(0.93, 0.2 + 0.1 * points),
    intensity: Math.min(
      1,
      (visual?.energy ?? 0.46) * 0.5 + 0.22 + 0.03 * points,
    ),
  };
}
export function recommend(
  id: string,
  p: Profile,
  tracks: Track[],
  recent: string[] = [],
  liked: string[] = [],
  avoid?: string,
) {
  const scores = tracks
    .filter(available)
    .map((t) => {
      const match = (m: Feeling) =>
        t.primary === m ? 4 : t.secondary.includes(m) ? 2 : 0;
      const affinity =
        match(p.primary) + p.secondary.reduce((v, m) => v + match(m) * 0.4, 0);
      const tie =
        Array.from(id + t.id).reduce(
          (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0,
          2166136261,
        ) /
        2 ** 32;
      return {
        t,
        affinity,
        value:
          affinity -
          Math.abs(t.intensity - p.intensity) +
          (liked.includes(t.id) ? 0.45 : 0) -
          (recent.includes(t.id) ? 0.85 : 0) -
          (avoid === t.id ? 10 : 0) +
          tie * 0.23,
      };
    })
    .filter((x) => x.affinity > 0)
    .sort((a, b) => b.value - a.value);
  return scores[0]?.t;
}
export function makeCue(profile: Profile, t?: Track): Cue {
  return {
    profile,
    track: t?.id ?? null,
    start: t?.start ?? 0,
    end: t?.end ?? null,
    continuous: false,
    method: "auto",
  };
}

export function resolveCue(photo?: Cue, album?: Cue) {
  if (photo?.method === "off" || photo?.method === "none") return null;
  if (photo?.method === "manual") return photo;
  if (album?.track && (album.continuous || photo?.method !== "mood"))
    return album;
  return photo ?? album;
}
