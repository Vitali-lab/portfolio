#!/usr/bin/env node
// Generate an image in Qwen Chat (chat.qwen.ai) using attached reference(s) via browse.
// Usage: node scripts/kosmo_art/gen_qwen.mjs <outName> <promptFile> <ref1> [ref2...]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const TMP = "/private/var/folders/48/gk9cvt9s4ms0l9zjh5j_91540000gn/T/opencode";
const BROWSE = "/Users/user/.local/bin/browse";
const TAB = process.env.QWEN_TAB || "1555557471";
const [outName, promptFile, ...refs] = process.argv.slice(2);
if (!outName || !promptFile || !refs.length) {
  console.error("usage: gen_qwen.mjs <outName> <promptFile> <ref1> [ref2...]");
  process.exit(1);
}
const prompt = fs.readFileSync(promptFile, "utf8").trim();
const refNames = refs.map((r) => {
  const src = r.startsWith("/") ? r : path.resolve(r);
  const target = path.join(TMP, "in-" + path.basename(src).replace(/[^a-zA-Z0-9._-]/g, "_"));
  if (path.resolve(src) !== path.resolve(target)) fs.copyFileSync(src, target);
  return path.basename(target);
});

const js = `
const refNames = ${JSON.stringify(refNames)};
const PROMPT = ${JSON.stringify(prompt)};
const tmp = ${JSON.stringify(TMP + "/")};
try { await page.goto("https://chat.qwen.ai/", { waitUntil: "domcontentloaded", timeout: 60000 }); } catch (e) {}
let ready = false;
for (let i = 0; i < 30 && !ready; i++) {
  await page.waitForTimeout(800);
  ready = await page.evaluate(() => !!document.querySelector("textarea") && !!document.querySelector("#filesUpload"));
}
if (!ready) return { status: "no_editor", tail: await page.evaluate(() => document.body.innerText.slice(-400)) };
await page.waitForTimeout(1200);
const prevGen = await page.evaluate(() => document.querySelectorAll('img[src*="/t2i/"]').length);
try {
  await page.locator("#filesUpload").setInputFiles(refNames.map(n => tmp + n));
} catch (e) { return { status: "upload_failed", err: String(e).slice(0,400) }; }
await page.waitForTimeout(4500);
const ta = page.locator("textarea").first();
await ta.click();
await ta.fill(PROMPT);
await page.waitForTimeout(1800);
let submitted = false;
for (let attempt = 0; attempt < 12 && !submitted; attempt++) {
  await page.evaluate(() => {
    const b = document.querySelector('button[aria-label="Отправить"], button[aria-label="Send"]');
    if (b) {
      b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      b.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
      b.click();
    }
  });
  await page.waitForTimeout(1800);
  const st = await page.evaluate(() => ({ val: (document.querySelector("textarea")?.value || "").trim(), url: location.href }));
  if (!st.val && st.url.includes("/c/")) { submitted = true; break; }
}
if (!submitted) return { status: "submit_failed", tail: await page.evaluate(() => document.body.innerText.slice(-400)) };
let meta = null;
const started = Date.now();
for (let i = 0; i < 110; i++) {
  await page.waitForTimeout(2000);
  if (Date.now() - started > 300000) return { status: "timeout", tail: await page.evaluate(() => document.body.innerText.slice(-400)) };
  const st = await page.evaluate((prev) => {
    const imgs = [...document.querySelectorAll('img[src*="/t2i/"]')];
    const last = imgs[imgs.length - 1];
    const generating = /Генерация изображения|Generating/.test(document.body.innerText.slice(-800));
    return { n: imgs.length, w: last ? last.naturalWidth : 0, h: last ? last.naturalHeight : 0, generating };
  }, prevGen);
  if (st.n > prevGen && st.w >= 256 && !st.generating) { meta = st; break; }
}
if (!meta) return { status: "no_image", tail: await page.evaluate(() => document.body.innerText.slice(-400)) };
await page.waitForTimeout(1200);
const url = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('img[src*="/t2i/"]')];
  const img = imgs[imgs.length - 1];
  if (!img) return null;
  return img.src.split("&x-oss-process=")[0].split("?x-oss-process=")[0];
});
if (!url) return { status: "extract_failed" };
return { status: "ok", url, meta };
`;

const jsPath = path.join(TMP, "gen-qwen-run.js");
fs.writeFileSync(jsPath, js);
let stdout = "";
try {
  stdout = execFileSync(BROWSE, ["execute", "--tab", String(TAB), "--timeoutMs", "360000", "--file", jsPath], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 8,
  });
} catch (e) {
  stdout = (e.stdout || "") + "\n" + (e.stderr || "");
  console.error(stdout.slice(-1500));
  process.exit(1);
}
function extractJson(text) {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; }
      }
    }
  }
  return null;
}
const res = extractJson(stdout);
if (!res || res.status !== "ok") {
  console.error("FAILED:", JSON.stringify(res || stdout.slice(-800)).slice(0, 1500));
  process.exit(1);
}
const outPath = path.join(TMP, `${outName}.png`);
const r = await fetch(res.url);
if (!r.ok) {
  console.error("download failed", r.status);
  process.exit(1);
}
const buf = Buffer.from(await r.arrayBuffer());
fs.writeFileSync(outPath, buf);
console.log(JSON.stringify({ ok: true, outPath, url: res.url.slice(0, 90), bytes: buf.length, w: res.meta.w, h: res.meta.h }));
