import { test } from "node:test";
import assert from "node:assert/strict";
import { days, nextDate, occasions } from "../src/types/calendar";
import { cameraTime, filenameTime } from "../src/types/capture";
import { byCapture, displayTitle, type Memory } from "../src/types/memory";
import { movieTime } from "../src/server/drive/video-time";

test("gallery hides generated names and keeps personal titles", () => {
  const id = "E04F5738-F23F-45D6-BBE5-A41C6ECEF6BB";
  for (const title of [id, id + ".png", "IMG_4813.PNG", "clip.mov"])
    assert.equal(displayTitle({ title }), "");
  assert.equal(displayTitle({ title: "Our evening", filename: "IMG_4813.PNG" }), "Our evening");
});

test("camera wall times stay local and UTC timestamps roll into the correct Indian day", () => {
  assert.equal(cameraTime("2025:02:01 18:42:02")?.time, "18:42:02");
  assert.deepEqual(cameraTime("2025-02-01T18:42:02Z"), {
    capture: "2025-02-02",
    time: "00:12:02",
    source: "camera",
  });
  assert.equal(cameraTime("2025:02:30 10:00:00"), undefined);
  assert.equal(filenameTime("VID_20250305_142358.mp4")?.time, "14:23:58");
});
test("sort by day then second, breaking ties by numeric filename", () => {
  const m = (id: string, time: string, date = "2025-05-01") =>
    ({ id, time, date, title: id }) as Memory;
  const list = [
    m("10", "09:02:03"),
    m("3", "09:02:01"),
    m("2", "09:02:03"),
    m("4", "00:00:00", "2025-05-02"),
  ];
  assert.deepEqual(
    list.sort(byCapture).map((x) => x.id),
    ["3", "2", "10", "4"],
  );
  assert.deepEqual(
    list.sort((a, b) => byCapture(b, a)).map((x) => x.id),
    ["4", "10", "2", "3"],
  );
});
test("QuickTime and MP4 creation timestamps skip video payloads", async () => {
  for (const version of [0, 1]) {
    const head = Buffer.alloc(64);
    head.writeUInt32BE(1000000);
    head.write("mdat", 4);
    const tail = Buffer.alloc(64);
    tail.writeUInt32BE(64);
    tail.write("moov", 4);
    tail.writeUInt32BE(56, 8);
    tail.write("mvhd", 12);
    tail[16] = version;
    tail.writeUInt32BE(
      2082844800 + Date.parse("2025-05-01T20:00:00Z") / 1000,
      version ? 24 : 20,
    );
    const offsets: number[] = [];
    const stamp = await movieTime(1000064, async (offset) => {
      offsets.push(offset);
      return offset ? tail : head;
    });
    assert.deepEqual(offsets, [0, 1000000]);
    assert.deepEqual(stamp, {
      capture: "2025-05-02",
      time: "01:30:00",
      source: "video",
    });
  }
});
test("calendar counts civil days and handles leap anniversaries", () => {
  assert.equal(days("2024-02-28", "2024-03-01"), 2);
  assert.equal(nextDate("2024-02-29", "2026-02-27"), "2026-02-28");
  assert.equal(nextDate("2024-02-29", "2027-03-01"), "2028-02-29");
  assert.equal(nextDate("2026-01-03", "2026-01-03"), "2026-01-03");
  assert.equal(occasions([], "2026-01-03", "2026-01-03")[0].next, "2027-01-03");
  assert.equal(nextDate("2020-01-03", "2026-01-03"), "2026-01-03");
});
