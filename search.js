// search.js — web search + summarization for scanned wines.
//
// Runs entirely in the browser (static site, no backend). Two tiers:
//   1. Wikipedia REST API (free, keyless, CORS-enabled) — the reliable base for
//      origin, grape, and tasting characteristics.
//   2. Optional Tavily web search — set a key in localStorage under
//      "wine_search_key" to enrich with real web results (average cost,
//      review scores). Without it, those fields are reported as unavailable.
//
// Exposes window.searchWine(details) -> Promise<{ summary, cost, reviewScore,
// sources, region, grape }>.

const WIKI_API = "https://en.wikipedia.org/w/api.php";
const WIKI_REST = "https://en.wikipedia.org/api/rest_v1";
const TAVILY_URL = "https://api.tavily.com/search";

function getSearchKey() {
  return localStorage.getItem("wine_search_key") || "";
}

const WINEAPI_URL = "https://api.wineapi.io";

// Fixed USD -> GBP rate (approx. 0.79). WineAPI always returns prices in USD,
// so we convert to pounds for display. Update this value if the rate drifts.
const USD_TO_GBP = 0.79;

function gbp(amount) {
  const v = Math.round(amount * USD_TO_GBP * 100) / 100;
  return v % 1 === 0 ? v.toFixed(0) : v.toFixed(2);
}

function getWineApiKey() {
  return localStorage.getItem("wine_wineapi_key") || "";
}

function buildQuery(details) {
  const parts = [details.producer, details.name, details.vintage, details.varietal].filter(Boolean);
  return parts.join(" ") || details.name || "wine";
}

// Fetch with a hard timeout so the UI never hangs on "searching the Web".
async function fetchWithTimeout(url, options, ms = 20000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

// ---- Wikipedia ----
async function wikiSearchTitles(query) {
  const url =
    `${WIKI_API}?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
    `&srlimit=3&format=json&origin=*`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error("wikipedia search failed");
  const data = await res.json();
  return (data.query && data.query.search || []).map((h) => h.title);
}

async function wikiSummary(title) {
  const url = `${WIKI_REST}/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return null;
  const data = await res.json();
  const extract = (data.extract || "").trim();
  return extract || null;
}

// ---- Tavily (optional) ----
async function tavilySearch(query) {
  // Remote mode: route through the Worker proxy, which holds the owner's
  // shared Tavily key (never exposed in the browser).
  if (typeof window.apiFetch === "function" && window.dbUseRemote) {
    try {
      const res = await window.apiFetch("/api/search", {
        method: "POST",
        timeout: 25000,
        body: JSON.stringify({ query, max_results: 5 }),
      });
      if (res && Array.isArray(res.results)) return res.results;
    } catch (e) {
      /* proxy unavailable — fall back to local key below */
    }
  }
  const key = getSearchKey();
  if (!key) return [];
  const res = await fetchWithTimeout(TAVILY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: key, query, max_results: 5 }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.results || []).map((r) => r.content || "").filter(Boolean);
}

// ---- WineAPI (optional, structured wine database) ----
// Pulls structured wine records from WineAPI (api.wineapi.io). In remote
// mode the Worker injects WINEAPI_API_KEY so every user shares the same
// service; locally a key can be set in localStorage "wine_wineapi_key".
// Returns { texts, structured } where texts feed the Gemini structuring
// pass and structured carries the raw records for direct field use.
// WineAPI's search is fuzzy, so a long query can return a wrong top match.
// We score every result against the wine details we already know and keep
// the best one instead of trusting results[0].
function normWine(s) {
  return String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function scoreWineResult(result, details) {
  if (!result || !details) return 0;
  let score = 0;
  const rName = normWine(result.name);
  const rWinery = normWine(result.winery);
  const rRegion = normWine(result.region);
  const dProducer = normWine(details.producer);
  const dName = normWine(details.name);
  const dVarietal = normWine(details.varietal);
  const dRegion = normWine(details.region);
  const dVintage = String(details.vintage || "").trim();
  if (dProducer && rWinery && (rWinery.includes(dProducer) || dProducer.includes(rWinery))) score += 40;
  if (dName && rName && (rName.includes(dName) || dName.includes(rName))) score += 30;
  if (dRegion && rRegion && (rRegion.includes(dRegion) || dRegion.includes(rRegion))) score += 15;
  if (dVarietal && result.type && normWine(result.type).includes(dVarietal)) score += 10;
  if (dVintage && result.vintage && String(result.vintage) === dVintage) score += 5;
  return score;
}

function pickBestWineResult(results, details) {
  let best = null;
  let bestScore = 0;
  for (const r of results || []) {
    const s = scoreWineResult(r, details);
    if (s > bestScore) {
      bestScore = s;
      best = r;
    }
  }
  return { best, bestScore };
}

async function wineApiSearch(query, details, limit = 5) {
  try {
    let data;
    if (typeof window.apiFetch === "function" && window.dbUseRemote) {
      const res = await window.apiFetch("/api/wineapi", {
        method: "POST",
        timeout: 25000,
        body: JSON.stringify({ query, details, limit }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "WineAPI error (" + res.status + ")");
      }
      data = await res.json();
    } else {
      const key = getWineApiKey();
      if (!key) return { texts: [], structured: null };
      const url = WINEAPI_URL + "/wines/search?q=" + encodeURIComponent(query) + "&limit=" + limit;
      const res = await fetchWithTimeout(url, { headers: { "X-API-Key": key } }, 15000);
      if (!res.ok) throw new Error("WineAPI error (" + res.status + ")");
      const searchData = await res.json();
      const { best: scored } = pickBestWineResult(searchData.results || [], details);
      let detail = null;
      if (scored && scored.id) {
        try {
          const dres = await fetchWithTimeout(
            WINEAPI_URL + "/wines/" + scored.id,
            { headers: { "X-API-Key": key } },
            15000
          );
          if (dres.ok) detail = await dres.json();
        } catch (e) { /* detail optional */ }
      }
      data = { results: scored ? [scored] : [], detail };
    }
    const results = (data.results || []).slice(0, limit);
    if (!results.length) return { texts: [], structured: null };
    const texts = formatWineApi(results, data.detail);
    return { texts, structured: { results, detail: data.detail } };
  } catch (e) {
    return { texts: [], structured: null };
  }
}

function formatWineApi(results, detail) {
  const texts = [];
  for (const r of results) {
    const parts = [];
    if (r.name) parts.push(r.name);
    if (r.winery) parts.push("Winery: " + r.winery);
    if (r.vintage) parts.push("Vintage: " + r.vintage);
    if (r.type) parts.push("Type: " + r.type);
    if (r.region) parts.push("Region: " + r.region);
    if (r.country) parts.push("Country: " + r.country);
    if (r.averageRating) {
      const pct = Math.round((r.averageRating / 5) * 100);
      parts.push("Average rating: " + r.averageRating + " / 5 (" + pct + " / 100, " + (r.ratingsCount || 0) + " ratings)");
    }
    texts.push(parts.join(". "));
  }
  const d = detail && !Array.isArray(detail) ? detail : (Array.isArray(detail) ? detail[0] : null);
  if (d) {
    const parts = [];
    if (d.name) parts.push(d.name);
    if (d.classification) parts.push("Classification: " + d.classification);
    if (d.body) parts.push("Body: " + d.body);
    if (d.acidity) parts.push("Acidity: " + d.acidity);
    if (d.alcoholContent) parts.push("Alcohol: " + d.alcoholContent + "%");
    if (d.grapes && d.grapes.length) parts.push("Grapes: " + d.grapes.map((g) => g.name || g).join(", "));
    if (d.description) parts.push(d.description);
    if (d.priceRange && d.priceRange.min != null) parts.push("Price range: £" + gbp(d.priceRange.min) + "-£" + gbp(d.priceRange.max) + " GBP");
    if (d.scores && d.scores.length) parts.push("Scores: " + d.scores.map((s) => (s.score || s) + "/100").join(", "));
    if (d.pairings && d.pairings.length) parts.push("Pairings: " + d.pairings.join(", "));
    texts.push(parts.join(". "));
  }
  return texts.filter(Boolean);
}

// ---- Gemini structuring of web results (optional) ----
// After Tavily returns raw web text, a Gemini Flash model turns it into
// structured wine fields. Uses the same Gemini API key as vision
// (localStorage "wine_vision_key"). If no key is set, or Gemini fails,
// the search still works — it just falls back to the regex heuristics.
const STRUCTURE_CONFIG = {
  // Set this to the Gemini Flash model you want to use for structuring.
  geminiModel: "gemini-4-hydrogen",
  endpoint: "https://generativelanguage.googleapis.com/v1beta/models/",
};

function getGeminiKey() {
  return localStorage.getItem("wine_gemini_key") || localStorage.getItem("wine_vision_key") || "";
}

const STRUCTURE_PROMPT =
  "You are a wine expert. Given web search results about a wine, extract the " +
  "following structured fields. Return ONLY a JSON object with exactly these keys: " +
  '"name", "producer", "origin", "grape", "classification", "abv", "tasting". ' +
  "Use null for any field you cannot determine.\n" +
  "- name: the specific bottling, cuvée, proprietary name, or vineyard\n" +
  "- producer: the estate, château, domaine, or brand that made/bottled it\n" +
  "- origin: the appellation/region where the grapes were grown\n" +
  "- grape: the grape variety or blend (mark NV if non-vintage)\n" +
  "- classification: quality tier or ageing terms (e.g. Grand Cru, Reserva, Gran Reserva, Estate Bottled)\n" +
  "- abv: alcohol by volume percentage (e.g. 13.5%)\n" +
  "- tasting: style, colour, sweetness, acidity, tannin, body, aromas, flavours, and finish\n" +
  "LANGUAGE RULE: Output every field value in English. If the web results are in " +
  "another language, translate each value into English. Keep only proper brand/ " +
  "estate names as-is. Never leave a value in its original language.\n" +
  "Do not include any other text.";

async function callGeminiStructure(apiKey, texts) {
  const url =
    STRUCTURE_CONFIG.endpoint +
    STRUCTURE_CONFIG.geminiModel +
    ":generateContent?key=" +
    encodeURIComponent(apiKey);

  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: STRUCTURE_PROMPT + "\n\nWEB RESULTS:\n" + texts.join("\n\n") },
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
    throw new Error(`Gemini structuring error (${res.status}).${detail}`);
  }

  const data = await res.json();
  const text =
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text;
  if (!text) throw new Error("Gemini structuring returned no content.");
  try {
    const cleaned = text.replace(/```json|```/g, "").trim();
    return JSON.parse(cleaned);
  } catch (e) {
    throw new Error("Gemini structuring returned unreadable output.");
  }
}

async function structureWebResults(webTexts) {
  if (!webTexts || !webTexts.length) return null;
  // Remote mode: route through the Worker proxy (shared Gemini key).
  if (typeof window.apiFetch === "function" && window.dbUseRemote) {
    try {
      const res = await window.apiFetch("/api/structure", {
        method: "POST",
        timeout: 25000,
        body: JSON.stringify({
          prompt: STRUCTURE_PROMPT,
          texts: webTexts,
          model: STRUCTURE_CONFIG.geminiModel,
        }),
      });
      if (res && res.text) {
        try {
          return JSON.parse(res.text.replace(/```json|```/g, "").trim());
        } catch (e) {
          return null;
        }
      }
    } catch (e) {
      /* proxy unavailable — fall back to local key below */
    }
  }
  const key = getGeminiKey();
  if (!key || !webTexts || !webTexts.length) return null;
  try {
    return await callGeminiStructure(key, webTexts);
  } catch (e) {
    return null; // never break the search if structuring fails
  }
}

// ---- Field extraction from free text ----
function extractPrice(text) {
  const m = text.match(/\$\s?\d+(?:\.\d{2})?/g);
  return m ? m[0].replace(/\s/g, "") : null;
}

function extractReviewScore(text) {
  const m = text.match(/(\d{1,3})\s*\/\s*100/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n <= 100) return n;
  }
  const m2 = text.match(/(\d{1,3})\s*out\s*of\s*100/i);
  if (m2) {
    const n = parseInt(m2[1], 10);
    if (n <= 100) return n;
  }
  return null;
}

// Pull a representative, informative sentence out of a web result so the
// summary reflects real web content rather than only boilerplate.
function extractLeadSentence(text) {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  const sentences = clean.split(/(?<=[.!?])\s+/);
  for (const s of sentences) {
    const t = s.trim();
    if (t.length < 40 || t.length > 220) continue;
    if (/^(the |a |an |this |it |wine |vintage )/i.test(t)) return t;
  }
  for (const s of sentences) {
    const t = s.trim();
    if (t.length >= 40 && t.length <= 220) return t;
  }
  return null;
}

const TASTE_TERMS = [
  "blackberry", "cherry", "cassis", "plum", "raspberry", "currant", "fig",
  "tobacco", "cedar", "leather", "vanilla", "oak", "spice", "pepper",
  "clove", "mint", "herb", "earth", "mineral", "flint", "butter",
  "hazelnut", "almond", "citrus", "lemon", "lime", "grapefruit", "apple",
  "pear", "tropical", "passionfruit", "melon", "honey", "floral", "rose",
  "violet", "grass", "stone fruit", "peach", "apricot", "chocolate",
  "coffee", "velvety", "silky", "tannin", "acid", "dry", "sweet",
  "fruity", "earthy", "smoky", "crisp", "bold", "structured",
];

function extractTasteWords(text) {
  const lower = text.toLowerCase();
  const found = TASTE_TERMS.filter((t) => lower.includes(t));
  return found.length ? found.slice(0, 6).join(", ") : null;
}

// ---- Summary assembly (~150 words) ----
function buildSummary(details, wikiText, webTexts, cost, reviewScore, structured) {
  const producer = (structured && structured.producer) || details.producer || "";
  const name = (structured && structured.name) || details.name || "";
  const label = [producer, name].filter(Boolean).join(" ") || "This wine";
  const vintage = details.vintage ? `The ${details.vintage} vintage` : "This vintage";
  const grape = (structured && structured.grape) || details.varietal || "its principal grape variety";
  const region = (structured && structured.origin) || details.region || "its home region";

  const allText = wikiText + " " + webTexts.join(" ");
  const taste = extractTasteWords(allText);
  const webLead = webTexts.map(extractLeadSentence).find(Boolean) || null;

  const sentences = [];
  sentences.push(`${label} is produced in ${region}, made primarily from ${grape}.`);
  if (webLead) {
    sentences.push(webLead);
  } else {
    sentences.push(
      `${vintage} reflects the character of its growing season, generally delivering ` +
      "the balance and structure the house is known for."
    );
  }
  if (structured && structured.tasting) {
    sentences.push(`Tasting notes: ${structured.tasting}.`);
  } else if (taste) {
    sentences.push(`On the nose and palate, expect ${taste}.`);
  } else if (wikiText) {
    sentences.push(`Tasting notes emphasize the varietal character and regional style.`);
  }
  if (structured && structured.classification) {
    sentences.push(`Classification: ${structured.classification}.`);
  }
  if (structured && structured.abv) {
    sentences.push(`ABV ${structured.abv}.`);
  }
  if (cost) {
    sentences.push(`Typical retail pricing is around ${cost} per bottle.`);
  } else {
    sentences.push(`Average cost varies by retailer and market.`);
  }
  if (reviewScore !== null) {
    sentences.push(`It holds an average critical score of ${reviewScore}/100.`);
  } else {
    sentences.push(`Critic scores are not widely aggregated for this bottle.`);
  }

  let summary = sentences.join(" ");
  const words = summary.split(/\s+/);
  if (words.length > 150) {
    summary = words.slice(0, 150).join(" ") + " …";
  }
  return summary;
}

// ---- Cache (avoid re-fetching the same wine) ----
const CACHE_KEY = "wine_search_cache";
const CACHE_MAX = 50;

function cacheKeyFor(details) {
  const base = buildQuery(details).toLowerCase().replace(/\s+/g, " ");
  // Include whether Tavily enrichment is enabled so cached results without a
  // key are never reused after a key is added (and vice-versa). In remote mode
  // enrichment is always available via the Worker proxy.
  const enriched = getSearchKey() || (typeof window.dbUseRemote !== "undefined" && window.dbUseRemote);
  return enriched ? base + ":t" : base;
}

function getCached(details) {
  try {
    const map = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    return map[cacheKeyFor(details)] || null;
  } catch (e) {
    return null;
  }
}

function setCached(details, info) {
  try {
    const map = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    map[cacheKeyFor(details)] = { ...info, ts: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > CACHE_MAX) delete map[keys[0]];
    localStorage.setItem(CACHE_KEY, JSON.stringify(map));
  } catch (e) {
    /* storage full/unavailable — ignore */
  }
}

// ---- Main entry (cached) ----
async function doSearch(details) {
  const query = buildQuery(details);
  const sources = [];
  let wikiText = "";
  let webTexts = [];

  // Wikipedia base
  try {
    const titles = await wikiSearchTitles(query);
    for (const t of titles) {
      const ext = await wikiSummary(t);
      if (ext) {
        wikiText = ext;
        sources.push("Wikipedia");
        break;
      }
    }
  } catch (e) {
    /* wikipedia unavailable — continue with web search / details */
  }

  // Optional Tavily enrichment
  try {
    webTexts = await tavilySearch(query);
    if (webTexts.length) sources.push("Web search");
  } catch (e) {
    /* tavily unavailable — fall back to wikipedia only */
  }

  // Optional WineAPI structured records — fed into the same Gemini
  // structuring pass so every source produces uniform wine fields.
  let wineApi = null;
  try {
    wineApi = await wineApiSearch(query, details);
    if (wineApi && wineApi.texts && wineApi.texts.length) {
      webTexts = webTexts.concat(wineApi.texts);
      sources.push("WineAPI");
    }
  } catch (e) {
    /* wineapi unavailable — continue with wikipedia / web search */
  }

  const allText = wikiText + " " + webTexts.join(" ");
  let cost = extractPrice(allText);
  let reviewScore = extractReviewScore(allText);
  // WineAPI returns structured price + critic scores directly. Prefer them
  // over the fragile free-text regexes: priceRange gives a real price, and
  // the scores array holds 0-100 critic scores. Also convert the 0-5
  // averageRating to the 0-100 scale when it beats the extracted score.
  if (wineApi && wineApi.structured) {
    const detail = wineApi.structured.detail;
    const top = wineApi.structured.results && wineApi.structured.results[0];
    if (detail && detail.priceRange && detail.priceRange.min != null) {
      // WineAPI prices are USD; convert to pounds for display.
      cost = "£" + gbp(detail.priceRange.min) + "-£" + gbp(detail.priceRange.max) + " GBP";
    }
    if (detail && detail.scores && detail.scores.length) {
      const best = detail.scores.reduce((m, s) => {
        const v = s && (s.score != null ? s.score : parseFloat(s.scoreText));
        return v != null && v > m ? v : m;
      }, 0);
      if (best > (reviewScore || 0)) reviewScore = best;
    }
    if (top && top.averageRating) {
      const s = Math.round((top.averageRating / 5) * 100);
      if (s > (reviewScore || 0)) reviewScore = s;
    }
  }

  const structured = await structureWebResults(webTexts);

  const summary = buildSummary(details, wikiText, webTexts, cost, reviewScore, structured);

  return {
    summary,
    cost,
    reviewScore,
    sources,
    region: (structured && structured.origin) || details.region || null,
    grape: (structured && structured.grape) || details.varietal || null,
    structured,
  };
}

async function searchWine(details) {
  const cached = getCached(details);
  if (cached) return cached;
  const info = await doSearch(details);
  setCached(details, info);
  return info;
}

// Auto-register new subcategories discovered by web search so they become part
// of the taxonomy schema (categories / bottle_categories tables).
async function registerDiscoveredCategories(info) {
  if (!info || !window.db || !window.db.addCategory) return;
  const cats = [];
  if (info.region && window.taxonomy) {
    const { region, country, village } = window.taxonomy.parseOrigin(info.region);
    if (country) {
      cats.push({ kind: "origin_country", name: country, parent: null });
      if (region) {
        cats.push({ kind: "origin_region", name: region, parent: country });
        if (village) cats.push({ kind: "origin_village", name: village, parent: region });
      }
    } else if (region) {
      cats.push({ kind: "origin_region", name: region, parent: null });
      if (village) cats.push({ kind: "origin_village", name: village, parent: region });
    }
  }
  if (info.grape) {
    const color = window.taxonomy ? window.taxonomy.grapeColor(info.grape) : null;
    if (color) {
      cats.push({ kind: "grape_color", name: color, parent: null });
      cats.push({ kind: "grape_varietal", name: info.grape, parent: color });
    } else {
      cats.push({ kind: "grape_varietal", name: info.grape, parent: null });
    }
  }
  const cls = info.structured && info.structured.classification;
  if (cls) cats.push({ kind: "classification", name: cls, parent: null });
  for (const c of cats) {
    try {
      await window.db.addCategory(c);
    } catch (_) {}
  }
}

window.searchWine = searchWine;
window.getSearchKey = getSearchKey;
window.registerDiscoveredCategories = registerDiscoveredCategories;
window.searchCache = { getCached, setCached, clear: () => localStorage.removeItem(CACHE_KEY) };
