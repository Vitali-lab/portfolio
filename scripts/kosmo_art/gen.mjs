#!/usr/bin/env node
// Generate an image in Gemini web using attached reference images via browse.
// Usage: node scripts/kosmo_art/gen.mjs <outName> <promptFile> <ref1> [ref2...]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const TMP = "/private/var/folders/48/gk9cvt9s4ms0l9zjh5j_91540000gn/T/opencode";
const BROWSE = "/Users/user/.local/bin/browse";
const TAB = process.env.GEMINI_TAB || "1555557435";
const [outName, promptFile, ...refs] = process.argv.slice(2);
if (!outName || !promptFile || !refs.length) {
  console.error("usage: gen.mjs <outName> <promptFile> <ref1> [ref2...]");
  process.exit(1);
}
const prompt = fs.readFileSync(promptFile, "utf8").trim();
const refNames = refs.map((r) => {
  const src = r.startsWith("/") ? r : path.resolve(r);
  const target = path.join(TMP, "in-" + path.basename(src).replace(/[^a-zA-Z0-9._-]/g, "_"));
  fs.copyFileSync(src, target);
  return path.basename(target);
});

const js = `
const refNames = ${JSON.stringify(refNames)};
const PROMPT = ${JSON.stringify(prompt)};
const tmp = ${JSON.stringify(TMP + "/")};
const TABID = ${TAB};
try { await page.goto("https://gemini.google.com/app", { waitUntil: "domcontentloaded", timeout: 60000 }); } catch (e) {}
let hasEditor = false;
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(1000);
  hasEditor = await page.evaluate(() => !!document.querySelector('div[contenteditable=true][aria-label]'));
  if (hasEditor) break;
}
if (!hasEditor) return { status: "no_editor", text: await page.evaluate(() => document.body.innerText.slice(-500)) };
await page.waitForTimeout(1500);
const closedDialogs = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].filter(b => (b.innerText || '').trim() === 'Закрыть' && b.getBoundingClientRect().width > 0);
  btns.forEach(b => b.click());
  return btns.length;
});
await page.waitForTimeout(800);
let up;
try {
  await page.locator('input[type=file][accept*="image"]').last().setInputFiles(refNames.map(n => tmp + n));
  up = "setInputFiles";
} catch (e) {
  return { status: "upload_failed", err: String(e).slice(0,500), closedDialogs };
}
let attached = false;
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(700);
  const n = await page.evaluate(() => document.querySelectorAll('.attachment-preview-wrapper img').length);
  if (n >= refNames.length) { attached = true; break; }
}
if (!attached) {
  const st = await page.evaluate(() => ({ imgs: document.querySelectorAll('.attachment-preview-wrapper img').length, wrap: (document.querySelector('.attachment-preview-wrapper')?.innerText||'').slice(0,200) }));
  return { status: "attach_failed", up, st };
}
const ed = page.locator('div[contenteditable=true][aria-label]').first();
await ed.click();
await ed.fill(PROMPT);
await page.waitForTimeout(3000);
let submitted = false;
for (let attempt = 0; attempt < 30 && !submitted; attempt++) {
  const pre = await page.evaluate(() => ({
    ed: (document.querySelector('div[contenteditable=true][aria-label]')?.innerText || '').trim(),
    stop: [...document.querySelectorAll('button')].some(b => /Остановить|Stop/i.test(b.getAttribute('aria-label') || ''))
  }));
  if (!pre.ed || pre.stop) { submitted = true; break; }
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.getAttribute('aria-label') === 'Отправить сообщение' && x.getBoundingClientRect().width > 0);
    if (b) {
      b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      b.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
      b.click();
    }
  });
  await page.waitForTimeout(2500);
  const st = await page.evaluate(() => ({
    ed: (document.querySelector('div[contenteditable=true][aria-label]')?.innerText || '').trim(),
    stop: [...document.querySelectorAll('button')].some(b => /Остановить|Stop/i.test(b.getAttribute('aria-label') || '')),
    url: location.href
  }));
  if (!st.ed || st.stop) submitted = true;
}
if (!submitted) return { status: "submit_failed", tail: await page.evaluate(() => document.body.innerText.slice(-500)) };
let lastSig = "", stable = 0, sawImages = false, sawStop = false, lastSnap = null;
const started = Date.now();
for (let i = 0; i < 200; i++) {
  await page.waitForTimeout(1500);
  if (Date.now() - started > 230000) return { status: "timeout", lastSnap };
  const snap = await page.evaluate(() => {
    const stopBtn = [...document.querySelectorAll('button')].some((b) => /Остановить|Stop response|Stop generating/i.test(b.getAttribute('aria-label') || ''));
    const imgs = [...document.querySelectorAll('img')].filter((img) => {
      if (!String(img.alt || '').includes('создано искусственным интеллектом')) return false;
      return (img.naturalWidth || 0) >= 256;
    }).map((img) => ({ w: img.naturalWidth, h: img.naturalHeight, complete: !!img.complete }));
    return { stopBtn, imgs, tail: (document.body ? document.body.innerText : '').slice(-250) };
  });
  lastSnap = snap;
  const sig = JSON.stringify(snap.imgs) + '|' + snap.stopBtn;
  if (snap.imgs.length > 0) sawImages = true;
  if (snap.stopBtn) sawStop = true;
  if (sawImages && (sawStop || snap.imgs.length > 0) && !snap.stopBtn && snap.imgs.every((x) => x.complete)) {
    if (sig === lastSig) stable++; else stable = 0;
  } else stable = 0;
  lastSig = sig;
  if (sawImages && !snap.stopBtn && stable >= 2) { await page.waitForTimeout(2000); break; }
}
if (lastSnap && lastSnap.tail && /Ошибка генерации|не удалось (?:создать|сгенерировать)|couldn't (?:create|generate)|failed to generate/i.test(lastSnap.tail)) {
  return { status: "generation_failed", lastSnap };
}
const meta = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('img')].filter((img) => String(img.alt || '').includes('создано искусственным интеллектом') && img.naturalWidth >= 256);
  const img = imgs[imgs.length - 1];
  if (!img) return { err: 'no_generated_img' };
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  window.__gemOut = c.toDataURL('image/png').split(',')[1] || '';
  return { w: img.naturalWidth, h: img.naturalHeight, len: window.__gemOut.length };
});
if (meta.err) return { status: "extract_failed", meta, lastSnap };
let b64 = '';
const step = 80000;
for (let off = 0; off < meta.len; off += step) {
  const chunk = await page.evaluate((o) => window.__gemOut.slice(o, o + 80000), off);
  b64 += chunk;
}
await files.write("gen-${outName}.b64", b64);
return { status: "ok", meta, written: b64.length, path: files.path("gen-${outName}.b64") };
`;

const jsPath = path.join(TMP, "gen-run.js");
fs.writeFileSync(jsPath, js);
let stdout = "";
try {
  stdout = execFileSync(BROWSE, ["execute", "--tab", String(TAB), "--timeoutMs", "280000", "--file", jsPath], {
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
const b64Path = path.join(path.dirname(TMP), `gen-${outName}.b64`);
const outPath = path.join(TMP, `${outName}.png`);
fs.writeFileSync(outPath, Buffer.from(fs.readFileSync(b64Path, "utf8"), "base64"));
console.log(JSON.stringify({ ok: true, outPath, w: res.meta.w, h: res.meta.h }));
