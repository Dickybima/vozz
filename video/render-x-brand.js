// Renders the X profile picture and header from video/x-brand.html:
//   node video/render-x-brand.js
// -> assets/brand/vozz-x-avatar.png (1000x1000) and assets/brand/vozz-x-header.png (1500x500)
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const SRC = "file://" + path.join(__dirname, "x-brand.html");
const OUT = [
  { view: "avatar", w: 1000, h: 1000, file: "assets/brand/vozz-x-avatar.png" },
  { view: "banner", w: 1500, h: 500, file: "assets/brand/vozz-x-header.png" },
];

(async () => {
  const browser = await chromium.launch();
  for (const o of OUT) {
    const page = await browser.newPage({ viewport: { width: o.w, height: o.h }, deviceScaleFactor: 1 });
    await page.goto(`${SRC}?view=${o.view}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.locator("#" + o.view).screenshot({ path: path.join(ROOT, o.file) });
    console.log("wrote", o.file);
    await page.close();
  }
  await browser.close();
})();
