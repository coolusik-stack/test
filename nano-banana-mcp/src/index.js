/**
 * Nano Banana 3 custom connector: a remote MCP server on Cloudflare Workers.
 *
 *   POST /mcp/<ACCESS_TOKEN>   MCP over Streamable HTTP (stateless JSON-RPC)
 *   GET  /img/<id>.<ext>       a generated image, served from KV
 *
 * Bindings
 *   GEMINI_API_KEY  secret  Google AI Studio API key
 *   ACCESS_TOKEN    secret  long random string; it is part of the connector URL,
 *                           so only someone who knows the URL can spend the key
 *   IMAGES          KV      generated images (expire after IMAGE_TTL_DAYS)
 *   MODEL           var     optional, default gemini-nano-banana-3
 *   IMAGE_TTL_DAYS  var     optional, default 30
 *
 * No dependencies, so the file can also be pasted into the dashboard editor.
 */

const SERVER = { name: "nano-banana", version: "1.0.0" };
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/interactions";
const DEFAULT_MODEL = "gemini-nano-banana-3";

const FORMATS = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const RATIOS = ["1:1", "3:2", "2:3", "4:3", "3:4", "4:5", "5:4", "9:16", "16:9", "21:9"];
const SIZES = ["1K", "2K", "4K"];

const MAX_REFS = 6;
const MAX_REF_BYTES = 10 * 1024 * 1024;
// Larger results are returned as a link only, to keep the tool result small.
const MAX_INLINE_BYTES = 600 * 1024;

const TOOL = {
  name: "generate_image",
  title: "Generate image (Nano Banana 3)",
  description:
    "Generate a new image, or edit / restyle existing images, with Google's Nano Banana 3. " +
    "Returns a public link to the image; show that link to the user. " +
    "To edit an image, or to iterate on an earlier result, pass its URL in image_urls and " +
    "describe the change in prompt. Write detailed prompts: subject, setting, style, lighting, " +
    "and any exact text to render.",
  inputSchema: {
    type: "object",
    properties: {
      prompt: { type: "string", description: "What to generate, or how to change the reference images." },
      aspect_ratio: { type: "string", enum: RATIOS, description: "Default 1:1." },
      image_size: { type: "string", enum: SIZES, description: "Default 1K. Larger sizes are slower and cost more." },
      format: { type: "string", enum: Object.keys(FORMATS), description: "Default jpeg; png when transparent is true." },
      transparent: { type: "boolean", description: "Transparent background (true RGBA). Forces png or webp output." },
      image_urls: {
        type: "array",
        items: { type: "string" },
        maxItems: MAX_REFS,
        description: "https URLs of reference images to edit or draw from (png, jpg or webp).",
      },
    },
    required: ["prompt"],
  },
};

// ------------------------------------------------------------- helpers ----
function b64ToBytes(b64) {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(b64);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes) {
  if (typeof bytes.toBase64 === "function") return bytes.toBase64();
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

// Compare digests so the check takes the same time wherever the strings differ.
async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

function sniffMime(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return "image/webp";
  return null;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// A failure the caller can act on; reported as a tool error, not a crash.
class ToolError extends Error {}

// -------------------------------------------------------------- images ----
const IMG_PATH = /^\/img\/([a-f0-9]{32})\.(?:jpg|png|webp)$/;

async function loadStored(env, id) {
  const { value, metadata } = await env.IMAGES.getWithMetadata(id, "arrayBuffer");
  if (!value) return null;
  return { bytes: new Uint8Array(value), mime: metadata?.mime || "application/octet-stream" };
}

async function loadReference(env, origin, raw) {
  let url;
  try { url = new URL(raw); } catch { throw new ToolError(`image_urls: not a valid URL: ${raw}`); }
  if (url.protocol !== "https:") throw new ToolError(`image_urls: only https URLs are accepted: ${raw}`);

  // Our own images come straight from KV; a Worker cannot fetch itself reliably.
  const own = url.origin === origin && url.pathname.match(IMG_PATH);
  if (own) {
    const hit = await loadStored(env, own[1]);
    if (!hit) throw new ToolError(`image_urls: that image has expired: ${raw}`);
    return { type: "image", data: bytesToB64(hit.bytes), mime_type: hit.mime };
  }

  const res = await fetch(url, { headers: { Accept: "image/*" } });
  if (!res.ok) throw new ToolError(`image_urls: could not download (${res.status}): ${raw}`);
  if (Number(res.headers.get("content-length") || 0) > MAX_REF_BYTES) {
    throw new ToolError(`image_urls: larger than 10 MB: ${raw}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_REF_BYTES) throw new ToolError(`image_urls: larger than 10 MB: ${raw}`);
  const mime = sniffMime(bytes);
  if (!mime) throw new ToolError(`image_urls: not a png, jpg or webp image: ${raw}`);
  return { type: "image", data: bytesToB64(bytes), mime_type: mime };
}

// The image is the last image block in the interaction's output.
function pickOutput(interaction) {
  let image = null;
  const texts = [];
  const blocks = [];
  for (const step of interaction.steps || []) blocks.push(...(step.content || []));
  blocks.push(...(interaction.outputs || []));
  for (const c of blocks) {
    if (c?.type === "image" && c.data) image = c;
    else if (c?.type === "text" && c.text) texts.push(c.text);
  }
  return { image, text: texts.join("\n").trim() };
}

async function generateImage(env, origin, args) {
  const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
  if (!prompt) throw new ToolError("prompt is required.");
  if (!env.GEMINI_API_KEY) throw new ToolError("The server has no GEMINI_API_KEY secret set.");

  const aspect = args.aspect_ratio ?? "1:1";
  if (!RATIOS.includes(aspect)) throw new ToolError(`aspect_ratio must be one of ${RATIOS.join(", ")}.`);
  const size = args.image_size ?? "1K";
  if (!SIZES.includes(size)) throw new ToolError(`image_size must be one of ${SIZES.join(", ")}.`);
  const transparent = args.transparent === true;
  let format = args.format ?? (transparent ? "png" : "jpeg");
  if (!FORMATS[format]) throw new ToolError(`format must be one of ${Object.keys(FORMATS).join(", ")}.`);
  if (transparent && format === "jpeg") format = "png";

  const urls = Array.isArray(args.image_urls) ? args.image_urls : [];
  if (urls.length > MAX_REFS) throw new ToolError(`image_urls: at most ${MAX_REFS} images.`);
  const refs = await Promise.all(urls.map((u) => loadReference(env, origin, String(u))));

  const response_format = { type: "image", mime_type: FORMATS[format], aspect_ratio: aspect, image_size: size };
  if (transparent) response_format.background = "transparent";

  const res = await fetch(GEMINI, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      model: env.MODEL || DEFAULT_MODEL,
      input: refs.length ? [{ type: "text", text: prompt }, ...refs] : prompt,
      response_format,
    }),
  });
  const raw = await res.text();
  let body = null;
  try { body = JSON.parse(raw); } catch {}
  if (!res.ok) {
    const err = (Array.isArray(body) ? body[0] : body)?.error;
    throw new ToolError(`Gemini API error ${res.status}: ${err?.message || raw.slice(0, 400)}`);
  }

  const { image, text } = pickOutput(body || {});
  if (!image) {
    throw new ToolError(
      `No image was returned (status: ${body?.status ?? "unknown"})` + (text ? `: ${text.slice(0, 400)}` : "."),
    );
  }

  const bytes = b64ToBytes(image.data);
  const mime = sniffMime(bytes) || image.mime_type || FORMATS[format];
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const days = Math.max(1, Number(env.IMAGE_TTL_DAYS) || 30);
  await env.IMAGES.put(id, bytes, { expirationTtl: days * 86400, metadata: { mime } });

  const link = `${origin}/img/${id}.${EXT[mime] || "png"}`;
  const content = [{
    type: "text",
    text: `Image: ${link}\n${aspect}, ${size}, ${Math.round(bytes.length / 1024)} KB. The link expires in ${days} days.` +
      (text ? `\n\nModel note: ${text}` : ""),
  }];
  if (bytes.length <= MAX_INLINE_BYTES) content.push({ type: "image", data: image.data, mimeType: mime });
  return { content };
}

// ----------------------------------------------------------------- MCP ----
async function handleRpc(msg, env, origin) {
  const isRequest = msg && msg.id !== undefined && msg.id !== null;
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: msg?.id ?? null, error: { code, message } });

  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(-32600, "Invalid request");
  if (!isRequest) return null; // notification: nothing to answer

  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: SERVER,
        instructions: "Use generate_image to create or edit images with Nano Banana 3, then show the returned link.",
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: [TOOL] });
    case "tools/call": {
      if (msg.params?.name !== TOOL.name) return fail(-32602, `Unknown tool: ${msg.params?.name}`);
      try {
        return reply(await generateImage(env, origin, msg.params.arguments || {}));
      } catch (e) {
        const text = e instanceof ToolError ? e.message : `Unexpected error: ${e?.message || e}`;
        return reply({ content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

async function handleMcp(request, env, origin) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  let payload;
  try { payload = await request.json(); } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }
  if (Array.isArray(payload)) {
    const out = (await Promise.all(payload.map((m) => handleRpc(m, env, origin)))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const out = await handleRpc(payload, env, origin);
  return out ? json(out) : new Response(null, { status: 202 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const img = url.pathname.match(IMG_PATH);
    if (img && (request.method === "GET" || request.method === "HEAD")) {
      const hit = await loadStored(env, img[1]);
      if (!hit) return new Response("Not found", { status: 404 });
      return new Response(request.method === "HEAD" ? null : hit.bytes, {
        headers: {
          "Content-Type": hit.mime,
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const mcp = url.pathname.match(/^\/mcp\/([^/]+)\/?$/);
    if (mcp) {
      if (!env.ACCESS_TOKEN) return new Response("Server is missing the ACCESS_TOKEN secret", { status: 500 });
      if (!(await sameSecret(decodeURIComponent(mcp[1]), env.ACCESS_TOKEN))) {
        return new Response("Not found", { status: 404 });
      }
      return handleMcp(request, env, url.origin);
    }

    if (url.pathname === "/") return new Response("nano-banana-mcp is running.\n");
    return new Response("Not found", { status: 404 });
  },
};
