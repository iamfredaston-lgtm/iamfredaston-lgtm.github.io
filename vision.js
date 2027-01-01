// vision.js — sends a wine-label photo to a vision AI model and extracts bottle details.
//
// To enable real AI extraction, set an API key in one of two ways:
//   1. Set VISION_CONFIG.apiKey below, or
//   2. Store a key in localStorage under "wine_vision_key".
//
// Default provider is OpenAI. To use Google Gemini instead, set
// VISION_CONFIG.provider = "gemini" and use a Gemini API key.
// When no key is set, extractWineInfo falls back to deterministic demo data so
// the full UX flow (capture -> "reading" -> pre-filled form) still works.

const VISION_CONFIG = {
  apiKey: "",
  provider: "gemini", // "openai" | "gemini" (free)
  geminiModel: "gemini-4-hydrogen",
  openaiEndpoint: "https://api.openai.com/v1/chat/completions",
  openaiModel: "gpt-4o-mini",
};

window.VISION_BUILD = "v12";

const EXTRACT_PROMPT =
  "You are a wine label reader. Look at this photo of a wine bottle label and " +
  "extract the following fields. Return ONLY a JSON object with these keys: " +
  '"producer", "name", "vintage", "varietal", "region". ' +
  "Use null for any field you cannot determine. The vintage is a 4-digit year. " +
  "LANGUAGE RULE: All field values must be written in English. If the label text " +
  "is in another language (French, Italian, Spanish, etc.), translate every value " +
  "into English. Keep only the proper brand/estate name exactly as printed. " +
  "Never output a value in its original language. " +
  "Do not include any other text.";

function getApiKey() {
  return VISION_CONFIG.apiKey || localStorage.getItem("wine_vision_key") || "";
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.readAsDataURL(blob);
  });
}

// Downscale/compress the photo before sending to the vision API. Phone photos
// are several MB; base64 inflates them ~33%, which can exceed the API's image
// size limits and cause "reading failed" errors.
async function compressImage(blob, maxDim = 1024, quality = 0.8) {
  const dataUrl = await blobToDataURL(blob);
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error("Could not load image."));
    img.src = dataUrl;
  });
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

function parseResult(text) {
  try {
    const cleaned = text.replace(/```json|```/g, "").trim();
    const data = JSON.parse(cleaned);
    return {
      producer: data.producer || null,
      name: data.name || null,
      vintage: data.vintage ? String(data.vintage) : null,
      varietal: data.varietal || null,
      region: data.region || null,
    };
  } catch (e) {
    throw new Error("Vision model returned unreadable output.");
  }
}

// Fetch with a hard timeout so the UI never hangs on "reading label".
async function fetchWithTimeout(url, options, ms = 12000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

// Resolve/reject a promise within a hard time limit. Covers the ENTIRE API
// call (fetch headers + streaming JSON body), so a slow response can't hang.
function withTimeout(promise, ms, msg) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(msg)), ms);
    promise.then(
      (v) => { clearTimeout(id); resolve(v); },
      (e) => { clearTimeout(id); reject(e); }
    );
  });
}

// ---- Google Gemini (free tier) ----
async function callGemini(apiKey, base64, mime) {
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    VISION_CONFIG.geminiModel +
    ":generateContent?key=" +
    encodeURIComponent(apiKey);

  return withTimeout(
    (async () => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: EXTRACT_PROMPT },
                { inline_data: { mime_type: mime, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      });

      if (!res.ok) {
        let detail = "";
        try {
          const e = await res.json();
          detail = e.error && e.error.message ? " " + e.error.message : "";
        } catch (_) {}
        throw new Error(`Vision API error (${res.status}).${detail}`);
      }

      const data = await res.json();
      const text =
        data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        data.candidates[0].content.parts &&
        data.candidates[0].content.parts[0] &&
        data.candidates[0].content.parts[0].text;
      if (!text) throw new Error("Vision API returned no content.");
      return text;
    })(),
    12000,
    "Vision API timed out"
  );
}

// ---- OpenAI (optional, OpenAI-compatible) ----
async function callOpenAI(apiKey, dataUrl) {
  return withTimeout(
    (async () => {
      const res = await fetch(VISION_CONFIG.openaiEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: VISION_CONFIG.openaiModel,
          messages: [
            { role: "system", content: "You extract structured data from wine label photos." },
            {
              role: "user",
              content: [
                { type: "text", text: EXTRACT_PROMPT },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
          response_format: { type: "json_object" },
        }),
      });

      if (!res.ok) {
        throw new Error(`Vision API error (${res.status}).`);
      }

      const data = await res.json();
      const text = data.choices && data.choices[0] && data.choices[0].message.content;
      if (!text) throw new Error("Vision API returned no content.");
      return text;
    })(),
    12000,
    "Vision API timed out"
  );
}

// Demo fallback: returns plausible label data when no API key is configured.
function demoExtract() {
  const demos = [
    { producer: "Domaine Leflaive", name: "Puligny-Montrachet", vintage: "2019", varietal: "Chardonnay", region: "Burgundy, France" },
    { producer: "Château Margaux", name: "Margaux", vintage: "2016", varietal: "Red Blend", region: "Bordeaux, France" },
    { producer: "Tenuta San Guido", name: "Sassicaia", vintage: "2018", varietal: "Cabernet Sauvignon", region: "Tuscany, Italy" },
    { producer: "Cloudy Bay", name: "Sauvignon Blanc", vintage: "2021", varietal: "Sauvignon Blanc", region: "Marlborough, NZ" },
  ];
  return demos[Math.floor(Math.random() * demos.length)];
}

async function extractWineInfo(imageBlob) {
  const dataUrl = await compressImage(imageBlob);
  const base64 = dataUrl.split(",")[1];
  const mime = dataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg";
  let proxyError = "";

  // Remote mode: use the Worker proxy, which holds the owner's shared key.
  // No key is ever exposed in the browser.
  if (typeof window.apiFetch === "function" && window.dbUseRemote) {
    try {
      const res = await window.apiFetch("/api/vision", {
        method: "POST",
        timeout: 25000,
        body: JSON.stringify({
          provider: VISION_CONFIG.provider,
          model: VISION_CONFIG.provider === "gemini" ? VISION_CONFIG.geminiModel : VISION_CONFIG.openaiModel,
          prompt: EXTRACT_PROMPT,
          base64,
          mime,
          dataUrl,
        }),
      });
      if (res && res.text) return parseResult(res.text);
    } catch (err) {
      console.error("Vision proxy failed:", err);
      proxyError = err && err.message ? err.message : String(err);
    }
  }

  // Local mode fallback: per-user key, or demo data when none is set.
  const key = getApiKey();
  if (!key) {
    // Simulate a short "reading" delay so the UX feels real.
    await new Promise((r) => setTimeout(r, 1400));
    const demo = { ...demoExtract(), demo: true };
    if (proxyError) demo._error = "Vision proxy failed: " + proxyError;
    return demo;
  }

  try {
    let text;
    if (VISION_CONFIG.provider === "gemini") {
      text = await callGemini(key, base64, mime);
    } else {
      text = await callOpenAI(key, dataUrl);
    }
    return parseResult(text);
  } catch (err) {
    // If the AI call fails or times out, fall back to sample data so the scan
    // always completes. The form marks it as demo so it isn't mistaken for real.
    console.error("Vision extraction failed:", err);
    const demo = { ...demoExtract(), demo: true };
    demo._error = err && err.message ? err.message : String(err);
    return demo;
  }
}

window.extractWineInfo = extractWineInfo;
window.compressImage = compressImage;
