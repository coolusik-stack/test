#!/usr/bin/env node
/**
 * scrollcraft asset generator: Google Nano Banana 3 via the Gemini
 * Interactions API (synchronous, no job polling).
 *
 *   POST https://generativelanguage.googleapis.com/v1beta/interactions
 *        { model, input, response_format }
 *
 * COMMANDS
 *   still  <prompt> <out.png> [--ar 16:9] [--size 2K] [--ref a.png ...]
 *          [--transparent] [--model gemini-nano-banana-3]
 *          Text-to-image, or an edit / reference-guided image when --ref is
 *          given (repeatable, local files). --size is 1K | 2K | 4K | 8K.
 *          --transparent asks for a true RGBA PNG (Nano Banana 3 only).
 *          The output format follows the extension: .png, .jpg or .webp.
 *
 *   probe  check that the key works and the model is visible, then exit.
 *
 * Env: GEMINI_API_KEY, read from the project-root .env if not already set.
 *      Get one at https://aistudio.google.com/api-keys
 */

import fs from "node:fs";
import path from "node:path";

const API = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MODEL = "gemini-nano-banana-3";

const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

// ---------------------------------------------------------------- key ----
function findEnv(start) {
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i++) {
    const p = path.join(dir, ".env");
    if (fs.existsSync(p)) return p;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}
function loadKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  const envPath = findEnv(process.cwd());
  if (!envPath) throw new Error("GEMINI_API_KEY not set and no .env found walking up from " + process.cwd());
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*GEMINI_API_KEY\s*=\s*(.+?)\s*$/);
    if (m) return m[1].replace(/^["']|["']$/g, "");
  }
  throw new Error("GEMINI_API_KEY not found in " + envPath);
}

// ------------------------------------------------------------- helpers ----
function mimeOf(file) {
  const mime = MIME[path.extname(file).slice(1).toLowerCase()];
  if (!mime) throw new Error(`unsupported image extension: ${file} (use png, jpg or webp)`);
  return mime;
}

function imagePart(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error("input not found: " + abs);
  return { type: "image", data: fs.readFileSync(abs).toString("base64"), mime_type: mimeOf(abs) };
}

async function call(pathname, key, body) {
  const res = await fetch(`${API}${pathname}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch { j = null; }
  // Errors arrive as { error } or, on some routes, [{ error }].
  const err = (Array.isArray(j) ? j[0] : j)?.error;
  if (!res.ok) throw new Error(`${res.status} ${err?.message || text.slice(0, 500)}`);
  return j;
}

// The image is the last image block across the interaction's model_output steps.
function lastImage(interaction) {
  let img = null;
  const texts = [];
  for (const step of interaction.steps || []) {
    for (const c of step.content || []) {
      if (c.type === "image" && c.data) img = c;
      else if (c.type === "text" && c.text) texts.push(c.text);
    }
  }
  return { img, text: texts.join("\n") };
}

function flag(argv, name, dflt = null) {
  const i = argv.indexOf(name);
  return i > -1 && argv[i + 1] ? argv[i + 1] : dflt;
}
function flags(argv, name) {
  const out = [];
  argv.forEach((a, i) => { if (a === name && argv[i + 1]) out.push(argv[i + 1]); });
  return out;
}

// ---------------------------------------------------------------- main ----
const [cmd, ...rest] = process.argv.slice(2);

try {
  if (cmd === "probe") {
    const model = flag(rest, "--model", DEFAULT_MODEL);
    const j = await call(`/models/${encodeURIComponent(model)}`, loadKey());
    console.log("ok:", j.name || model, j.displayName ? `(${j.displayName})` : "");

  } else if (cmd === "still") {
    const [prompt, out] = rest;
    if (!prompt || !out || prompt.startsWith("--") || out.startsWith("--")) {
      throw new Error('usage: nanobanana.mjs still "<prompt>" <out.png> [--ar 16:9] [--size 2K] [--ref a.png] [--transparent]');
    }
    const transparent = rest.includes("--transparent");
    const mime = mimeOf(out);
    if (transparent && mime !== "image/png") throw new Error("--transparent needs a .png output");

    const refs = flags(rest, "--ref");
    const input = refs.length
      ? [{ type: "text", text: prompt }, ...refs.map(imagePart)]
      : prompt;

    const response_format = {
      type: "image",
      mime_type: mime,
      aspect_ratio: flag(rest, "--ar", "16:9"),
      image_size: flag(rest, "--size", "2K"),
    };
    if (transparent) response_format.background = "transparent";

    const t0 = Date.now();
    const interaction = await call("/interactions", loadKey(), {
      model: flag(rest, "--model", DEFAULT_MODEL),
      input,
      response_format,
    });
    const { img, text } = lastImage(interaction);
    if (!img) {
      throw new Error(`no image returned (status: ${interaction.status})` + (text ? `: ${text.slice(0, 500)}` : ""));
    }
    const abs = path.resolve(out);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, Buffer.from(img.data, "base64"));
    console.log(`${out}  (${Math.round((Date.now() - t0) / 1000)}s)`);

  } else {
    throw new Error("usage: nanobanana.mjs <still|probe> ...   (see the header of this file)");
  }
} catch (e) {
  console.error("error:", e.message);
  process.exit(1);
}
