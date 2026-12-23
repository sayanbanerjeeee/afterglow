import fs from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
const loadTool = createRequire(import.meta.url);
const { chromium } = loadTool("playwright-core");
async function main() {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage();
    page.on("console", (m) => console.log(m.text()));
    page.on("pageerror", console.error);
    await page.addScriptTag({
      content: loadTool("esbuild").buildSync({
        entryPoints: ["tools/film/scene.js"],
        bundle: true,
        write: false,
      }).outputFiles[0].text,
    });
    await page.evaluate(
      (src) => window.setup(src),
      "data:image/png;base64," +
        fs.readFileSync("tools/film/gallery.png", "base64"),
    );
    const preview = process.argv[2];
    const ff =
      !preview &&
      spawn(
        "ffmpeg",
        [
          "-loglevel",
          "error",
          "-y",
          "-framerate",
          "60",
          "-f",
          "image2pipe",
          "-vcodec",
          "mjpeg",
          "-i",
          "-",
          "-pix_fmt",
          "yuv420p",
          "-c:v",
          "libx264",
          "-crf",
          "18",
          "-preset",
          "fast",
          "-movflags",
          "+faststart",
          "public/our-hall.mp4",
        ],
        { stdio: ["pipe", "inherit", "inherit"] },
      );
    for (let i = 0; i < 1200; i++) {
      if (preview && ![110, 340, 490, 602, 747, 920, 1120].includes(i))
        continue;
      const data = Buffer.from(
        (await page.evaluate((f) => window.frame(f / 60), i)).split(",")[1],
        "base64",
      );
      if (preview)
        fs.writeFileSync(process.env.TEMP + "/walk" + i + ".jpg", data);
      else if (!ff.stdin.write(data)) await once(ff.stdin, "drain");
      if (i % 60 === 0) console.log(i, new Date().toISOString());
    }
    if (ff) {
      ff.stdin.end();
      if ((await once(ff, "exit"))[0]) throw Error("Encoder failed");
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
