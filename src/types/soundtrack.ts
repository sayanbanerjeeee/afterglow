export function musicLink(raw: string) {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.port || url.username || url.password)
      return;
    if (url.hostname === "open.spotify.com") {
      const path = url.pathname.match(
        /^\/(?:intl-[a-z-]+\/)?((?:playlist|album|track)\/[a-zA-Z0-9]{22})\/?$/,
      )?.[1];
      if (path)
        return {
          name: "Spotify",
          url: "https://open.spotify.com/" + path,
          embed: "https://open.spotify.com/embed/" + path,
        };
    }
    if (
      url.hostname === "music.apple.com" &&
      /^\/[a-z]{2}\/(playlist|album|song)\/(?:[^/]+\/)?[\w.-]+\/?$/.test(
        url.pathname,
      )
    ) {
      const id = url.searchParams.get("i");
      const path = url.pathname + (id && /^\d+$/.test(id) ? "?i=" + id : "");
      return {
        name: "Apple Music",
        url: "https://music.apple.com" + path,
        embed: "https://embed.music.apple.com" + path,
      };
    }
  } catch {
    return;
  }
}
export type Mood = { energy: number; brightness: number };
export type Passage = Mood & { start: number; file: File };
const unit = (n: number) => Math.min(1, Math.max(0, n));

export function photoMood(data: Uint8ClampedArray, description: string): Mood {
  let total = 0,
    square = 0,
    chroma = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255,
      g = data[i + 1] / 255,
      b = data[i + 2] / 255;
    const light = 0.213 * r + 0.715 * g + 0.072 * b;
    total += light;
    square += light ** 2;
    chroma += Math.max(r, g, b) - Math.min(r, g, b);
  }
  const count = data.length / 4,
    brightness = total / count;
  const contrast = Math.sqrt(Math.max(0, square / count - brightness ** 2));
  const bias =
    /\b(dance|party|birthday|festival|celebration|concert|joy)\b/i.test(
      description,
    )
      ? 0.31
      : /\b(quiet|sunset|sleep|calm|cuddle|peaceful|night)\b/i.test(description)
        ? -0.31
        : 0;
  return {
    energy: unit(1.4 * contrast + (0.8 * chroma) / count + bias),
    brightness,
  };
}

// Compare overlapping 15-second windows using RMS level, attacks and treble energy.
export function passages(
  samples: Float32Array,
  rate: number,
  file: File,
): Passage[] {
  const result: Passage[] = [];
  for (
    let offset = 0;
    offset === 0 || offset + 15 * rate <= samples.length;
    offset += 8 * rate
  ) {
    let power = 0,
      treble = 0,
      attacks = 0,
      previous = 0;
    const end = Math.min(samples.length, offset + rate * 15);
    for (let i = offset; i < end; i += rate / 10) {
      let block = 0;
      for (let j = i; j < Math.min(end, i + rate / 10); j++) {
        block += samples[j] ** 2;
        if (j > 0) treble += (samples[j] - samples[j - 1]) ** 2;
      }
      if (block > previous * 1.8 && block > 0.03) attacks++;
      power += block;
      previous = block;
    }
    if (power / (end - offset) < 0.000001) continue;
    const db = 10 * Math.log10(power / (end - offset));
    result.push({
      file,
      start: offset / rate,
      energy: unit((db + 38) / 40 + attacks * 0.006),
      brightness: unit(Math.sqrt(treble / power) * 1.6),
    });
  }
  return result;
}
export function closest(mood: Mood, choices: Passage[]) {
  const cost = (p: Mood) =>
    (p.energy - mood.energy) ** 2 +
    0.55 * (p.brightness - mood.brightness) ** 2;
  return choices.reduce((best, p) => (cost(p) < cost(best) ? p : best));
}
