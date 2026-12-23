export type Stamp = {
  capture: string;
  time: string;
  source: "camera" | "video" | "filename" | "modified" | "drive";
};

const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function indiaTime(
  value: number | string,
  source: Stamp["source"],
): Stamp {
  const instant = new Date(value);
  const [capture, time] = clock.format(instant).split(" ");
  return { capture, time, source };
}

export function cameraTime(raw?: string): Stamp | undefined {
  const parts = raw?.match(
    /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):(\d\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?$/,
  );
  if (!parts) return;
  const [, y, m, d, h, min, s, zone] = parts;
  const capture = [y, m, d].join("-"),
    time = [h, min, s].join(":");
  const local = capture + "T" + time;
  const parsed = Date.parse(local + "Z");
  if (
    !Number.isFinite(parsed) ||
    new Date(parsed).toISOString().slice(0, 19) !== local ||
    Number(y) < 1
  )
    return;
  if (!zone) return { capture, time, source: "camera" };
  const zoned = Date.parse(local + zone);
  if (Number.isFinite(zoned)) return indiaTime(zoned, "camera");
}

export function filenameTime(name: string): Stamp | undefined {
  const match = name.match(
    /(?:^|\D)((?:19|20)\d\d)[_-]?(\d\d)[_-]?(\d\d)[_ T.-](\d\d)[.:-]?(\d\d)[.:-]?(\d\d)(?!\d)/,
  );
  if (!match) return;
  const [, y, m, d, h, min, s] = match;
  const stamp = cameraTime([y, m, d].join("-") + " " + [h, min, s].join(":"));
  if (stamp) return { ...stamp, source: "filename" };
}
