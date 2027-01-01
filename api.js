// API client for Love Wine.
// Replaces the old IndexedDB-only db.js. Talks to the Cloudflare Worker
// backend (Neon + R2). Keeps the same window.db interface so app.js needs
// minimal changes. Falls back to local IndexedDB when the API is not
// configured or unreachable.
//
// Set the Worker URL in localStorage "wine_api_base" (or edit API_BASE below).
// Default to the deployed Worker so clearing site data can't drop the app
// into local-only mode.

const DEFAULT_API_BASE = "https://love-wine-api.love-wine.workers.dev";
const API_BASE = (localStorage.getItem("wine_api_base") || DEFAULT_API_BASE).replace(/\/$/, "");
window.API_BASE = API_BASE;
window.DEFAULT_API_BASE = DEFAULT_API_BASE;

// ---- Local IndexedDB fallback (previous behavior) ----
const DB_NAME = "love-wine";
const DB_VERSION = 2;
const STORE = "bottles";
const CAT_STORE = "categories";

function openLocalDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(CAT_STORE)) {
        db.createObjectStore(CAT_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function localGetAll() {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function localAdd(bottle) {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(bottle);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function localDelete(id) {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function localGetAllCategories() {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CAT_STORE, "readonly");
    const req = tx.objectStore(CAT_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function localAddCategory(cat) {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CAT_STORE, "readwrite");
    tx.objectStore(CAT_STORE).put(cat);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function localReplaceAll(bottles) {
  const db = await openLocalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    store.clear();
    for (const b of bottles) store.put(b);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---- Mapping between app bottle shape and Neon row ----
function bottleToRow(b) {
  const sources = Array.isArray(b.summarySources) ? b.summarySources : [];
  const meta = {};
  if (b.type) meta.type = b.type;
  const sourcesJson = meta.type ? [...sources, { _meta: meta }] : sources;
  return {
    name: b.name ?? null,
    producer: b.producer ?? null,
    origin: b.origin ?? b.region ?? null,
    grape: b.grape ?? null,
    classification: b.classification ?? null,
    abv: b.abv ?? null,
    tasting: b.tasting ?? null,
    vintage: b.vintage ?? null,
    score: b.score ?? null,
    comment: b.note ?? null,
    summary: b.summary ?? null,
    summary_cost: b.summaryCost ?? null,
    summary_review: b.summaryReview ?? null,
    photo_url: b.photo ?? null,
    sources: sourcesJson,
  };
}

function rowToBottle(row) {
  const sources = Array.isArray(row.sources) ? row.sources : [];
  let type = null;
  const cleanSources = sources.filter((s) => {
    if (s && typeof s === "object" && s._meta) {
      type = s._meta.type || null;
      return false;
    }
    return true;
  });
  return {
    id: row.id,
    createdAt: row.createdAt || (row.created_at ? new Date(row.created_at).getTime() : null),
    name: row.name,
    producer: row.producer,
    origin: row.origin,
    region: row.origin || "Unknown region",
    grape: row.grape,
    classification: row.classification,
    abv: row.abv,
    tasting: row.tasting,
    vintage: row.vintage,
    score: row.score,
    note: row.comment,
    type: type || "Wine",
    photo: row.photo ?? row.photo_url,
    summary: row.summary,
    summaryCost: row.summaryCost ?? row.summary_cost,
    summaryReview: row.summaryReview ?? row.summary_review,
    summarySources: cleanSources,
  };
}

// Derive the category links for a bottle (using the taxonomy vocabulary). These
// are sent with the bottle so the Worker can populate the categories /
// bottle_categories tables. Kept here (not in taxonomy.js) so api.js stays
// self-contained; taxonomy.js is loaded before any call actually runs.
function bottleCategoryLinks(b) {
  const links = [];
  if (window.taxonomy) {
    const { region, country, village } = window.taxonomy.parseOrigin(b.region || b.origin);
    if (country) {
      links.push({ kind: "origin_country", name: country, parent: null });
      if (region) {
        links.push({ kind: "origin_region", name: region, parent: country });
        if (village) links.push({ kind: "origin_village", name: village, parent: region });
      }
    } else if (region) {
      links.push({ kind: "origin_region", name: region, parent: null });
      if (village) links.push({ kind: "origin_village", name: village, parent: region });
    }
    const grape = b.type || b.grape;
    const color = window.taxonomy.grapeColor(grape);
    if (color && grape) {
      links.push({ kind: "grape_color", name: color, parent: null });
      links.push({ kind: "grape_varietal", name: grape, parent: color });
    } else if (grape) {
      links.push({ kind: "grape_varietal", name: grape, parent: null });
    }
  }
  if (b.classification) links.push({ kind: "classification", name: b.classification, parent: null });
  return links;
}

// ---- Remote API calls ----

// Clerk session tokens expire (~60s). A token captured once at sign-in goes
// stale, so every later request 401s with "Unauthorized (signed-out)".
// Always ask Clerk for a fresh one; fall back to the cached token offline.
async function getFreshToken() {
  try {
    const clerk = window.Clerk;
    if (clerk && clerk.session && typeof clerk.session.getToken === "function") {
      const t = await clerk.session.getToken();
      if (t) {
        if (typeof window.setAuthToken === "function") window.setAuthToken(t);
        return t;
      }
    }
  } catch (_) {}
  return (typeof window.getAuthToken === "function" && window.getAuthToken()) || "";
}

async function apiFetch(path, options = {}, _retried = false) {
  const token = await getFreshToken();
  const controller = new AbortController();
  const timeoutMs = options.timeout || 8000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const { timeout, ...rest } = options;
  try {
    const res = await fetch(API_BASE + path, {
      ...rest,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(options.headers || {}),
      },
    });
    if (res.status === 401 && !_retried) {
      // Token was rejected — force a refresh and retry exactly once.
      clearTimeout(timer);
      try { if (window.Clerk && window.Clerk.session) await window.Clerk.session.getToken({ skipCache: true }); } catch (_) {}
      return apiFetch(path, options, true);
    }
    if (!res.ok) {
      let detail = "";
      try {
        const e = await res.json();
        detail = e.error ? " " + e.error : "";
      } catch (_) {}
      throw new Error("API error " + res.status + detail);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function remoteGetAll() {
  const rows = await apiFetch("/api/bottles");
  const bottles = rows.map(rowToBottle);
  // Sync cloud records into the local IndexedDB cache so they're available
  // offline (the service worker caches the shell; this caches the user's data).
  try {
    await localReplaceAll(bottles);
  } catch (_) {}
  return bottles;
}

async function remoteAdd(bottle) {
  const row = await apiFetch("/api/bottles", {
    method: "POST",
    body: JSON.stringify({ ...bottleToRow(bottle), categoryLinks: bottleCategoryLinks(bottle) }),
  });
  return rowToBottle(row);
}

async function remoteUpdate(bottle) {
  const row = await apiFetch("/api/bottles/" + encodeURIComponent(bottle.id), {
    method: "PUT",
    body: JSON.stringify({ ...bottleToRow(bottle), categoryLinks: bottleCategoryLinks(bottle) }),
  });
  return rowToBottle(row);
}

async function remoteGetAllCategories() {
  return apiFetch("/api/categories");
}

async function remoteAddCategory(cat) {
  return apiFetch("/api/categories", { method: "POST", body: JSON.stringify(cat) });
}

async function remoteDelete(id) {
  await apiFetch("/api/bottles/" + encodeURIComponent(id), { method: "DELETE" });
}

// ---- Public interface ----
const useRemote = !!API_BASE;

function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

async function getAllBottles() {
  if (useRemote && !isOffline()) {
    try {
      return await remoteGetAll();
    } catch (err) {
      // fall through to local on failure
    }
  }
  return localGetAll();
}

async function addBottle(bottle) {
  if (useRemote) {
    try {
      const saved = await remoteAdd(bottle);
      if (saved && saved.id) bottle.id = saved.id;
      return;
    } catch (err) {
      // fall through to local on failure
    }
  }
  return localAdd(bottle);
}

async function updateBottle(bottle) {
  if (useRemote) {
    try {
      return await remoteUpdate(bottle);
    } catch (err) {
      // fall through to local on failure
    }
  }
  return localAdd(bottle);
}

async function deleteBottle(id) {
  if (useRemote) {
    try {
      await remoteDelete(id);
      return;
    } catch (err) {
      // fall through to local on failure
    }
  }
  return localDelete(id);
}

async function getAllCategories() {
  if (useRemote && !isOffline()) {
    try {
      return await remoteGetAllCategories();
    } catch (err) {
      // fall through to local on failure
    }
  }
  return localGetAllCategories();
}

async function addCategory(cat) {
  if (!cat || !cat.kind || !cat.name) return;
  if (useRemote) {
    try {
      return await remoteAddCategory(cat);
    } catch (err) {
      // fall through to local on failure
    }
  }
  if (cat.id == null) {
    cat.id = "cat-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
  }
  return localAddCategory(cat);
}

// Upload an image to R2 (returns the public URL).
async function uploadImage(blob, filename) {
  const form = new FormData();
  form.append("file", blob, filename || "wine.jpg");
  const token = (typeof window.getAuthToken === "function" && window.getAuthToken()) || "";
  const res = await fetch(API_BASE + "/api/uploads", {
    method: "POST",
    headers: token ? { Authorization: "Bearer " + token } : {},
    body: form,
  });
  if (!res.ok) {
    let detail = "";
    try {
      const e = await res.json();
      detail = e.error ? " " + e.error : "";
    } catch (_) {}
    throw new Error("Upload error " + res.status + detail);
  }
  const data = await res.json();
  return data.url;
}

window.db = { getAllBottles, addBottle, updateBottle, deleteBottle, getAllCategories, addCategory };
window.uploadImage = uploadImage;
window.dbUseRemote = useRemote;
window.apiFetch = apiFetch;
