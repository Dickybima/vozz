/*
 * Renders the "Introducing VOZZ · coming soon" teaser: assets/vozz-teaser.mp4
 * (1920×1080, 30 fps, 30 s, with music) + assets/vozz-teaser-poster.jpg.
 *
 *   node video/render-teaser.js
 *
 * 1. Synthesizes the trailer soundtrack (video/trailer-music.py) and cuts it to 16 bars:
 *    bars 0–13 (intro, build, groove) + bars 20–23 (final impact), faded out at the end.
 * 2. Renders video/teaser.html frame by frame in Chromium and muxes it with ffmpeg.
 *
 * Requires Playwright (Chromium), ffmpeg (libx264 + aac) and python3 with numpy.
 */
const { chromium } = require("playwright");
const { spawn, spawnSync } = require("child_process");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "assets", "vozz-teaser.mp4");
const POSTER = path.join(ROOT, "assets", "vozz-teaser-poster.jpg");
const FPS = 30;
const BAR = (60 / 128) * 4;

function serve() {
  const types = { ".html": "text/html", ".svg": "image/svg+xml", ".js": "text/javascript" };
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} failed`);
};

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vozz-teaser-"));
  try {
    // 1. music
    const full = path.join(tmp, "full.wav");
    const wav = path.join(tmp, "teaser.wav");
    run("python3", [path.join(__dirname, "trailer-music.py"), full]);
    const total = 16 * BAR;
    run("ffmpeg", [
      "-y", "-loglevel", "error", "-i", full,
      "-filter_complex",
      `[0]atrim=0:${13 * BAR},asetpts=N/SR/TB[a];[0]atrim=${20 * BAR}:${23 * BAR},asetpts=N/SR/TB[b];` +
        `[a][b]concat=n=2:v=0:a=1,afade=t=out:st=${(total - 1.5).toFixed(3)}:d=1.5[out]`,
      "-map", "[out]", wav,
    ]);

    // 2. frames
    const server = await serve();
    const browser = await chromium.launch(fs.existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/video/teaser.html`);
    await page.evaluate(() => window.ready);
    const duration = await page.evaluate(() => window.DURATION);
    const frames = Math.round(duration * FPS);

    const ff = spawn("ffmpeg", [
      "-y", "-loglevel", "error",
      "-f", "image2pipe", "-framerate", String(FPS), "-i", "-",
      "-i", wav,
      "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", OUT,
    ], { stdio: ["pipe", "inherit", "inherit"] });

    for (let f = 0; f < frames; f++) {
      const b64 = await page.evaluate(async (t) => {
        await window.renderAt(t);
        return document.getElementById("c").toDataURL("image/jpeg", 0.93).split(",")[1];
      }, f / FPS);
      if (!ff.stdin.write(Buffer.from(b64, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
      if (f % FPS === 0) process.stdout.write(`\r${f / FPS}s / ${duration.toFixed(1)}s`);
    }
    ff.stdin.end();
    await new Promise((r, j) => ff.on("close", (c) => (c ? j(new Error("ffmpeg exit " + c)) : r())));
    run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "26", "-i", OUT, "-frames:v", "1", "-q:v", "2", POSTER]);
    console.log(`\nwrote ${OUT}\nwrote ${POSTER}`);
    await browser.close();
    server.close();
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
