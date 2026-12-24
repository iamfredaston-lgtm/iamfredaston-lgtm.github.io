// ---- Sample bottle data (seeded into IndexedDB on first run) ----
const SAMPLE_BOTTLES = [
  {
    id: 1,
    createdAt: 1600000000000,
    name: "Domaine Leflaive Puligny-Montrachet",
    vintage: 2019,
    score: 7,
    region: "Burgundy, France",
    type: "Chardonnay",
    note: "Butter and hazelnut, with a long, mineral finish. A stunning white.",
    photo: "https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=800&q=80",
  },
  {
    id: 2,
    createdAt: 1610000000000,
    name: "Château Margaux",
    vintage: 2016,
    score: 6,
    region: "Bordeaux, France",
    type: "Red Blend",
    note: "Silky tannins, cassis and cedar. Drinking beautifully now.",
    photo: "https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?w=800&q=80",
  },
  {
    id: 3,
    createdAt: 1620000000000,
    name: "Tenuta San Guido Sassicaia",
    vintage: 2018,
    score: 5,
    region: "Tuscany, Italy",
    type: "Cabernet Sauvignon",
    note: "Dark cherry, tobacco and a hint of mint. Bold and structured.",
    photo: "https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=800&q=80",
  },
  {
    id: 4,
    createdAt: 1630000000000,
    name: "Cloudy Bay Sauvignon Blanc",
    vintage: 2021,
    score: 4,
    region: "Marlborough, NZ",
    type: "Sauvignon Blanc",
    note: "Zesty grapefruit and passionfruit. Crisp and refreshing.",
    photo: "https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?w=800&q=80",
  },
];

const SCORE_LABELS = {
  1: "Poor",
  2: "Below average",
  3: "Okay",
  4: "Average",
  5: "Good",
  6: "Very good",
  7: "Exceptional",
};

let bottles = [];
let nextId = 100;
let searchTerm = "";
let minScore = 0;
let selectedScore = 5;
let currentPhoto = null;
let currentDetailBottle = null;
let detailScore = 5;

const feed = document.getElementById("feed");
const scanBtn = document.getElementById("scanBtn");
const photoInput = document.getElementById("photoInput");

// ---- Home view ----
const homeView = document.getElementById("homeView");
const wineCountStat = document.getElementById("wineCountStat");
const recentList = document.getElementById("recentList");
const viewAllLink = document.getElementById("viewAllLink");
const winesHead = document.getElementById("winesHead");
const menuBtnWines = document.getElementById("menuBtnWines");

// ---- Search screen ----
const searchScreen = document.getElementById("searchScreen");
const searchScreenBody = document.getElementById("searchScreenBody");
const searchBackBtn = document.getElementById("searchBackBtn");
const searchHomeBtn = document.getElementById("searchHomeBtn");
const searchHomeBtn2 = document.getElementById("searchHomeBtn2");

// ---- Sheet elements ----
const sheetOverlay = document.getElementById("sheetOverlay");
const sheetClose = document.getElementById("sheetClose");
const scanState = document.getElementById("scanState");
const scanPreviewImg = document.getElementById("scanPreviewImg");
const scanStatus = document.getElementById("scanStatus");
const bottleForm = document.getElementById("bottleForm");
const formPhoto = document.getElementById("formPhoto");
const fProducer = document.getElementById("fProducer");
const fName = document.getElementById("fName");
const fVintage = document.getElementById("fVintage");
const fType = document.getElementById("fType");
const fRegion = document.getElementById("fRegion");
const fNote = document.getElementById("fNote");

// ---- Score selector ----
const scoreDots = Array.from(document.querySelectorAll(".score-dot"));
const scoreLabel = document.getElementById("scoreLabel");

function scoreClass(score) {
  if (score >= 7) return "gold";
  if (score >= 5) return "rose";
  return "";
}

function scoreSelClass(n) {
  return scoreClass(n) === "gold" ? "sel-gold" : scoreClass(n) === "rose" ? "sel-rose" : "sel-wine";
}

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d)) return "";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function cardHTML(b) {
  return `
    <article class="card" data-id="${b.id}">
      <div class="card-name-row"><h3 class="wine-name">${b.name}</h3></div>
      <div class="card-body">
        <div class="card-photo-wrap">
          <img class="card-photo" src="${b.photo}" alt="${b.name}" loading="lazy">
        </div>
        <div class="card-info">
          <div class="wine-meta">
            ${b.type ? `<span class="tag grape-tag">${b.type}</span>` : ""}
            <span class="meta-text">${b.region || ""}${b.vintage ? " · " + b.vintage : ""}</span>
          </div>
          <div class="rating-badge">
            <span class="rating-num">${b.score != null ? b.score : "–"}/7</span>
            <span class="rating-label">Your rating</span>
          </div>
          ${formatDate(b.createdAt) ? `<div class="wine-date">Added ${formatDate(b.createdAt)}</div>` : ""}
        </div>
      </div>
    </article>
  `;
}

function visibleBottles() {
  // Newest reviews first (fall back to id for legacy bottles without a timestamp)
  return [...bottles].sort((a, b) => {
    const at = a.createdAt != null ? a.createdAt : a.id;
    const bt = b.createdAt != null ? b.createdAt : b.id;
    return bt - at;
  });
}

function render() {
  const list = visibleBottles();
  if (list.length === 0) {
    feed.innerHTML = bottles.length === 0
      ? `
        <div class="empty">
          <div class="empty-icon">🍷</div>
          <h2>No bottles yet</h2>
          <p>Scan your first bottle to start your wine journal.</p>
        </div>`
      : `
        <div class="empty">
          <div class="empty-icon">🔍</div>
          <h2>No matches</h2>
          <p>Try a different search or score filter.</p>
        </div>`;
    return;
  }
  feed.innerHTML = list.map(cardHTML).join("");
}

// ---- Score selector ----
function setScore(n) {
  selectedScore = n;
  scoreDots.forEach((d) => {
    const isSel = Number(d.dataset.score) === n;
    d.classList.toggle("selected", isSel);
    if (isSel) {
      d.classList.remove("sel-gold", "sel-rose", "sel-wine");
      d.classList.add(
        scoreClass(n) === "gold"
          ? "sel-gold"
          : scoreClass(n) === "rose"
          ? "sel-rose"
          : "sel-wine"
      );
    }
  });
  scoreLabel.textContent = `${n} — ${SCORE_LABELS[n]}`;
}

scoreDots.forEach((d) =>
  d.addEventListener("click", () => setScore(Number(d.dataset.score)))
);

// ---- Search Wine Library navigation ----
searchHomeBtn2.addEventListener("click", openSearch);
searchBackBtn.addEventListener("click", () => {
  if (searchStack.length <= 1) {
    showHome();
    return;
  }
  searchStack.pop();
  renderSearchView();
});
searchHomeBtn.addEventListener("click", showHome);

// ---- Sheet helpers ----
function openSheet(overlay = sheetOverlay) {
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  requestAnimationFrame(() => overlay.classList.add("open"));
}

function closeSheet(overlay = sheetOverlay) {
  overlay.classList.remove("open");
  document.body.style.overflow = "";
  setTimeout(() => {
    overlay.hidden = true;
  }, 250);
}

function showScanningState() {
  scanState.hidden = false;
  bottleForm.hidden = true;
  scanStatus.textContent = "Reading label…";
  scanStatus.classList.remove("demo");
}

function showForm(result) {
  scanState.hidden = true;
  bottleForm.hidden = false;

  formPhoto.src = currentPhoto;
  fProducer.value = result.producer || "";
  fName.value = result.name || "";
  fVintage.value = result.vintage || "";
  fType.value = result.varietal || "";
  fRegion.value = result.region || "";
  fNote.value = "";
  setScore(5);

  const oldNote = bottleForm.querySelector(".demo-note");
  if (oldNote) oldNote.remove();
  if (result.demo) {
    const note = document.createElement("p");
    note.className = "demo-note";
    note.textContent =
      "Demo data — set a vision API key in vision.js (or localStorage 'wine_vision_key') for real AI extraction.";
    bottleForm.insertBefore(note, bottleForm.firstChild);
  }
}

// ---- Web search summary ----
let currentSearchDetails = null;
let currentSearchInfo = null;

function chipsHTML(info) {
  const chips = [];
  if (info.cost) chips.push(`💰 ~${info.cost}`);
  if (info.reviewScore !== null) chips.push(`⭐ ${info.reviewScore}/100`);
  if (info.sources && info.sources.length) chips.push(`🔗 ${info.sources.join(", ")}`);
  return chips.map((c) => `<span class="chip">${c}</span>`).join("");
}

function renderSummary(info) {
  const text = document.getElementById("summaryText");
  const meta = document.getElementById("summaryMeta");
  const retry = document.getElementById("retrySearch");
  text.textContent = info.summary;
  retry.hidden = true;

  const chips = chipsHTML(info);
  if (chips) {
    meta.innerHTML = chips;
  } else {
    const hasKey = !!(window.getSearchKey && window.getSearchKey());
    meta.innerHTML =
      `<span class="chip chip-muted">No web sources found</span>` +
      `<span class="chip chip-muted">Tavily key: ${hasKey ? "set" : "not set"}</span>`;
  }

  // Backfill fields the vision pass left empty
  if (!fRegion.value.trim() && info.region) fRegion.value = info.region;
  if (!fType.value.trim() && info.grape) fType.value = info.grape;
}

async function runSearch(details) {
  const panel = document.getElementById("summaryPanel");
  const text = document.getElementById("summaryText");
  const meta = document.getElementById("summaryMeta");
  const retry = document.getElementById("retrySearch");
  if (!panel) return;

  currentSearchDetails = details;
  panel.hidden = false;
  text.textContent = "Searching the web for details…";
  meta.textContent = "";
  retry.hidden = true;

  try {
    const info = await Promise.race([
      window.searchWine(details),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("search timed out")), 45000)
      ),
    ]);
    currentSearchInfo = info;
    renderSummary(info);
    if (window.registerDiscoveredCategories) window.registerDiscoveredCategories(info);
  } catch (err) {
    text.textContent = "Couldn't find details for this wine online.";
    retry.hidden = false;
  }
}

const retryBtn = document.getElementById("retrySearch");
if (retryBtn) {
  retryBtn.addEventListener("click", () => {
    if (currentSearchDetails) runSearch(currentSearchDetails);
  });
}

// ---- Scan flow ----
scanBtn.addEventListener("click", () => {
  scanBtn.classList.add("pulse");
  setTimeout(() => scanBtn.classList.remove("pulse"), 400);
  showToast("Opening camera…");
  photoInput.click(); // opens camera on mobile, photo picker on desktop
});

photoInput.addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async () => {
    currentPhoto = reader.result;
    scanPreviewImg.src = currentPhoto;
    openSheet();
    showScanningState();

    try {
      const result = await Promise.race([
        window.extractWineInfo(file),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Timed out reading the label.")), 15000)
        ),
      ]);
      showForm(result);
      if (result && result.demo && result._error) {
        alert("AI unavailable: " + result._error);
      }
      runSearch(result);
    } catch (err) {
      const msg = err && err.message ? err.message : "Couldn't read the label. Please try again.";
      scanStatus.textContent = "Reading failed: " + msg;
    }
  };
  reader.readAsDataURL(file);
});

sheetClose.addEventListener("click", () => closeSheet());
sheetOverlay.addEventListener("click", (e) => {
  if (e.target === sheetOverlay) closeSheet();
});

// ---- Bottle detail view ----
const detailOverlay = document.getElementById("detailOverlay");
const detailClose = document.getElementById("detailClose");
const detailBody = document.getElementById("detailBody");

function openDetail(b) {
  const summaryBlock = b.summary
    ? `
      <div class="summary-panel">
        <div class="summary-head"><span class="summary-icon">📖</span><strong>About this wine</strong></div>
        <p class="summary-text">${b.summary}</p>
        <div class="summary-meta">${chipsHTML({
          cost: b.summaryCost,
          reviewScore: b.summaryReview,
          sources: b.summarySources || [],
        })}</div>
      </div>`
    : "";
  currentDetailBottle = b;
  detailScore = b.score;
  detailBody.innerHTML = `
    <img class="detail-photo" src="${b.photo}" alt="${b.name}">
    <div class="detail-title">${b.name}</div>
    <div class="detail-sub">${b.vintage || "NV"} · ${b.type} · ${b.region}</div>
    <div class="detail-score">
      <div class="score-badge ${scoreClass(b.score)}">${b.score}</div>
      <span>${SCORE_LABELS[b.score] || ""}</span>
    </div>
    ${summaryBlock}
    <div class="detail-comment">
      <span class="detail-edit-label">My comment</span>
      <textarea id="detailComment" rows="2" placeholder="Add a short comment…">${escapeHtml(b.note || "")}</textarea>
      <button type="button" class="btn-save-detail" id="saveDetailNote">Save comment</button>
    </div>
    <div class="detail-actions">
      <div class="detail-score-edit">
        <span class="detail-edit-label">My score</span>
        <div class="score-edit-dots" id="detailScoreDots">
          ${[1,2,3,4,5,6,7].map(n => `
            <button type="button" class="score-dot ${n===b.score?'selected':''} ${scoreSelClass(n)}" data-score="${n}">${n}</button>`).join("")}
        </div>
        <span class="detail-edit-score" id="detailScoreLabel">${b.score} — ${SCORE_LABELS[b.score] || ""}</span>
      </div>
      <div class="detail-btn-row">
        <button type="button" class="btn-save-detail" id="saveDetailScore">Save score</button>
        <button type="button" class="btn-delete" id="deleteBottle">Delete</button>
      </div>
    </div>
  `;
  openSheet(detailOverlay);
}

detailClose.addEventListener("click", () => closeSheet(detailOverlay));
detailOverlay.addEventListener("click", (e) => {
  if (e.target === detailOverlay) closeSheet(detailOverlay);
});

detailOverlay.addEventListener("click", (e) => {
  const dot = e.target.closest("#detailScoreDots .score-dot");
  if (dot && currentDetailBottle) {
    detailScore = Number(dot.dataset.score);
    detailOverlay.querySelectorAll("#detailScoreDots .score-dot").forEach((d) => {
      const on = Number(d.dataset.score) === detailScore;
      d.classList.toggle("selected", on);
      if (on) {
        d.classList.remove("sel-gold", "sel-rose", "sel-wine");
        d.classList.add(scoreSelClass(detailScore));
      }
    });
    const lbl = document.getElementById("detailScoreLabel");
    if (lbl) lbl.textContent = `${detailScore} — ${SCORE_LABELS[detailScore] || ""}`;
    return;
  }
  if (e.target.closest("#saveDetailScore")) {
    saveDetailScore();
    return;
  }
  if (e.target.closest("#saveDetailNote")) {
    saveDetailNote();
    return;
  }
  if (e.target.closest("#deleteBottle")) {
    deleteCurrentBottle();
  }
});

async function saveDetailScore() {
  if (!currentDetailBottle) return;
  if (isOffline()) { showToast("You're offline — connect to save."); return; }
  currentDetailBottle.score = detailScore;
  try {
    await window.db.updateBottle(currentDetailBottle);
    render();
    renderHome();
    showToast("Score updated");
  } catch (err) {
    showToast("Couldn't save score");
  }
}

async function saveDetailNote() {
  if (!currentDetailBottle) return;
  if (isOffline()) { showToast("You're offline — connect to save."); return; }
  const ta = document.getElementById("detailComment");
  currentDetailBottle.note = ta ? ta.value.trim() : "";
  try {
    await window.db.updateBottle(currentDetailBottle);
    render();
    renderHome();
    showToast("Comment saved");
  } catch (err) {
    showToast("Couldn't save comment");
  }
}

async function deleteCurrentBottle() {
  if (!currentDetailBottle) return;
  if (isOffline()) { showToast("You're offline — connect to delete."); return; }
  if (!confirm("Delete this bottle?")) return;
  const id = currentDetailBottle.id;
  try {
    await window.db.deleteBottle(id);
    bottles = bottles.filter((x) => x.id !== id);
    closeSheet(detailOverlay);
    render();
    renderHome();
    showToast("Bottle deleted");
  } catch (err) {
    showToast("Couldn't delete bottle");
  }
}

feed.addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  const id = card.dataset.id;
  const b = bottles.find((x) => String(x.id) === id);
  if (b) openDetail(b);
});

recentList.addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  const id = card.dataset.id;
  const b = bottles.find((x) => String(x.id) === id);
  if (b) openDetail(b);
});

// ---- Settings ----
const settingsOverlay = document.getElementById("settingsOverlay");
const settingsClose = document.getElementById("settingsClose");
const settingsForm = document.getElementById("settingsForm");
const setVisionKey = document.getElementById("setVisionKey");
const setGeminiKey = document.getElementById("setGeminiKey");
const setSearchKey = document.getElementById("setSearchKey");
const buildVersionEl = document.getElementById("buildVersion");
const menuBtn = document.getElementById("menuBtn");
if (buildVersionEl) buildVersionEl.textContent = "App v12 · Vision " + (window.VISION_BUILD || "?");

// In remote (Worker) mode the AI keys come from server secrets. Clear any
// leftover per-device keys so they don't sit in the browser.
if (typeof window.dbUseRemote !== "undefined" && window.dbUseRemote) {
  localStorage.removeItem("wine_vision_key");
  localStorage.removeItem("wine_gemini_key");
  localStorage.removeItem("wine_search_key");
}

menuBtn.addEventListener("click", () => {
  setVisionKey.value = localStorage.getItem("wine_vision_key") || "";
  setGeminiKey.value = localStorage.getItem("wine_gemini_key") || "";
  setSearchKey.value = localStorage.getItem("wine_search_key") || "";
  // In remote (Worker) mode the AI keys live as server secrets, so hide the
  // per-device key fields and show a note instead.
  const remote = typeof window.dbUseRemote !== "undefined" && window.dbUseRemote;
  const lkf = document.getElementById("localKeyFields");
  const rkn = document.getElementById("remoteKeysNote");
  if (lkf) lkf.hidden = remote;
  if (rkn) rkn.hidden = !remote;
  openSheet(settingsOverlay);
});

settingsClose.addEventListener("click", () => closeSheet(settingsOverlay));
settingsOverlay.addEventListener("click", (e) => {
  if (e.target === settingsOverlay) closeSheet(settingsOverlay);
});

settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const vk = setVisionKey.value.trim();
  const gk = setGeminiKey.value.trim();
  const sk = setSearchKey.value.trim();
  if (vk) localStorage.setItem("wine_vision_key", vk);
  else localStorage.removeItem("wine_vision_key");
  if (gk) localStorage.setItem("wine_gemini_key", gk);
  else localStorage.removeItem("wine_gemini_key");
  if (sk) localStorage.setItem("wine_search_key", sk);
  else localStorage.removeItem("wine_search_key");
  if (window.VISION_CONFIG) window.VISION_CONFIG.apiKey = vk;
  // The search cache is keyed by whether a Tavily key is present, so a change
  // here would otherwise serve stale results — clear it to be safe.
  if (window.searchCache) window.searchCache.clear();
  showToast("Settings saved");
  closeSheet(settingsOverlay);
});

// ---- Save (persist to IndexedDB) ----
function dataURLtoBlob(dataURL) {
  const [head, body] = dataURL.split(",");
  const mime = (head.match(/data:(.*?);/) || [])[1] || "image/jpeg";
  const bin = atob(body);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

let savingBottle = false;

bottleForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (savingBottle) return;
  if (isOffline()) {
    showToast("You're offline — connect to add wines.");
    return;
  }
  const name = fName.value.trim();
  if (!name) {
    fName.focus();
    return;
  }
  const btn = bottleForm.querySelector('button[type="submit"]');
  savingBottle = true;
  if (btn) btn.disabled = true;
  try {
    const info = currentSearchInfo || {};
    const st = info.structured || {};
    let photo = currentPhoto;
    // If remote backend is configured and we have a local data URL, upload to R2.
    if (window.dbUseRemote && photo && photo.startsWith("data:")) {
      try {
        photo = await window.uploadImage(dataURLtoBlob(photo), "wine.jpg");
      } catch (err) {
        // keep local data URL if upload fails
      }
    }
    const bottle = {
      id: nextId++,
      createdAt: Date.now(),
      name,
      vintage: fVintage.value ? Number(fVintage.value) : null,
      score: selectedScore,
      region: fRegion.value.trim() || "Unknown region",
      type: fType.value.trim() || "Wine",
      note: fNote.value.trim(),
      photo,
      // Gemini structured fields
      producer: st.producer || null,
      origin: st.origin || null,
      grape: st.grape || null,
      classification: st.classification || null,
      abv: st.abv || null,
      tasting: st.tasting || null,
      summary: info.summary || "",
      summaryCost: info.cost || null,
      summaryReview: info.reviewScore || null,
      summarySources: info.sources || [],
    };
    await window.db.addBottle(bottle);
    bottles.unshift(bottle);
    render();
    renderHome();
    closeSheet();
    photoInput.value = "";
    currentSearchInfo = null;
    currentSearchDetails = null;
  } finally {
    savingBottle = false;
    if (btn) btn.disabled = false;
  }
});

// ---- Search Wine Library screen ----
let searchStack = [];

function renderHome() {
  const count = bottles.length;
  if (wineCountStat) {
    wineCountStat.innerHTML = `🍷 <strong>${count}</strong> Wines`;
  }
  const recent = visibleBottles().slice(0, 5);
  recentList.innerHTML = recent.length
    ? recent.map(cardHTML).join("")
    : `<p class="empty-recent">No wines yet — scan your first bottle.</p>`;
}

function showHome() {
  searchStack = [];
  searchScreen.hidden = true;
  feed.hidden = true;
  winesHead.hidden = true;
  homeView.hidden = false;
  renderHome();
}

function showWines() {
  searchStack = [];
  searchScreen.hidden = true;
  homeView.hidden = true;
  winesHead.hidden = false;
  feed.hidden = false;
  render();
}

function openSearch() {
  searchStack = [{ type: "groups" }];
  feed.hidden = true;
  homeView.hidden = true;
  winesHead.hidden = true;
  searchScreen.hidden = false;
  renderSearchView();
}

viewAllLink.addEventListener("click", (e) => {
  e.preventDefault();
  showWines();
});

menuBtnWines.addEventListener("click", () => menuBtn.click());
homeBtnWines.addEventListener("click", () => showHome());

function icon(name) {
  const common = 'viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  const paths = {
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18"/>',
    grape: '<circle cx="9" cy="6" r="1.7"/><circle cx="13.5" cy="4.8" r="1.7"/><circle cx="16.5" cy="8" r="1.7"/><circle cx="7" cy="10" r="1.7"/><circle cx="11" cy="9" r="1.7"/><circle cx="14.5" cy="12" r="1.7"/><circle cx="9" cy="14" r="1.7"/><path d="M12 15l1.6 4.2a1.9 1.9 0 0 1-3.2 0Z"/>',
    medal: '<circle cx="12" cy="14" r="5"/><path d="M12 11.2l.85 1.7 1.9.27-1.37 1.34.32 1.87L12 15.5l-1.7.88.32-1.87-1.37-1.34 1.9-.27Z"/><path d="M9.2 9.5 7.2 3h9.6l-2 6.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    star: '<path d="m12 3 2.7 5.5 6 .9-4.35 4.25 1.03 6L12 17.35 6.62 19.65l1.03-6L3.3 9.4l6-.9Z"/>',
    date: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    pin: '<path d="M12 21s-7-5.3-7-11a7 7 0 0 1 14 0c0 5.7-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
    glass: '<path d="M8 3h8l-1.6 8.2a2.5 2.5 0 0 1-4.8 0Z"/><path d="M12 13.6V21M9 21h6"/>',
  };
  return `<svg ${common}>${paths[name] || ""}</svg>`;
}

function groupRow(icon, title, sub, actAttrs) {
  return `
    <button class="search-row" data-act="group" ${actAttrs} type="button">
      <span class="row-icon">${icon}</span>
      <span class="row-main"><strong>${title}</strong><small>${sub}</small></span>
      <span class="row-chevron">›</span>
    </button>`;
}

function countOrigin(tree) {
  let n = 0;
  for (const c of Object.keys(tree.originMap)) n += 1 + tree.originMap[c].regions.size;
  return n;
}

function countGrape(tree) {
  let n = 0;
  for (const c of Object.keys(tree.grapeMap)) n += tree.grapeMap[c].varietals.size;
  return n;
}

function groupsHTML() {
  const tree = window.taxonomy.buildTree(bottles);
  const rows = [];
  if (Object.keys(tree.originMap).length) {
    rows.push(groupRow(icon("globe"), "Origin", `${countOrigin(tree)} countries/regions`, `data-kind="origin"`));
  }
  if (Object.keys(tree.grapeMap).length) {
    rows.push(groupRow(icon("grape"), "Grape", `${countGrape(tree)} varieties`, `data-kind="grape"`));
  }
  if (Object.keys(tree.classMap).length) {
    rows.push(groupRow(icon("medal"), "Classification", `${Object.keys(tree.classMap).length} classes`, `data-kind="classification"`));
  }
  if (Object.keys(tree.vintageMap).length) {
    rows.push(groupRow(icon("calendar"), "Vintage", `${Object.keys(tree.vintageMap).length} years`, `data-kind="vintage"`));
  }
  rows.push(groupRow(icon("star"), "Score", "Filter by rating", `data-kind="score"`));
  rows.push(groupRow(icon("date"), "Date added", "Filter by date range", `data-kind="date"`));
  const keyword = `
    <div class="search-keyword">
      <input type="text" id="keywordInput" placeholder="Search by keyword…" autocomplete="off">
      <button class="search-keyword-btn" data-act="keyword" type="button">Search</button>
    </div>`;
  return `<div class="search-groups">${keyword}${rows.join("")}</div>`;
}

function originCountriesHTML() {
  const tree = window.taxonomy.buildTree(bottles);
  const countries = Object.keys(tree.originMap).filter((c) => c !== "__orphan");
  const rows = countries.map((c) => `
    <button class="search-row" data-act="country" data-country="${escapeHtml(c)}" type="button">
      <span class="row-icon">${icon("globe")}</span>
      <span class="row-main"><strong>${escapeHtml(c)}</strong><small>${tree.originMap[c].regions.size} region${tree.originMap[c].regions.size === 1 ? "" : "s"}</small></span>
      <span class="row-chevron">›</span>
    </button>`).join("");
  return `<div class="search-groups">${rows}</div>`;
}

function originRegionsHTML(country) {
  const tree = window.taxonomy.buildTree(bottles);
  const regions = tree.originMap[country] ? [...tree.originMap[country].regions] : [];
  const rows = regions.map((r) => `
    <button class="search-row" data-act="region" data-region="${escapeHtml(r)}" type="button">
      <span class="row-icon">${icon("pin")}</span>
      <span class="row-main"><strong>${escapeHtml(r)}</strong><small>${escapeHtml(country)}</small></span>
      <span class="row-chevron">›</span>
    </button>`).join("");
  return `<div class="search-groups"><p class="search-crumb">${escapeHtml(country)}</p>${rows}</div>`;
}

function grapeColorsHTML() {
  const tree = window.taxonomy.buildTree(bottles);
  const colors = Object.keys(tree.grapeMap);
  const rows = colors.map((c) => `
    <button class="search-row" data-act="color" data-color="${escapeHtml(c)}" type="button">
      <span class="row-icon">${icon("grape")}</span>
      <span class="row-main"><strong>${escapeHtml(c)}</strong><small>${tree.grapeMap[c].varietals.size} grape${tree.grapeMap[c].varietals.size === 1 ? "" : "s"}</small></span>
      <span class="row-chevron">›</span>
    </button>`).join("");
  return `<div class="search-groups">${rows}</div>`;
}

function grapeVarietalsHTML(color) {
  const tree = window.taxonomy.buildTree(bottles);
  const varietals = tree.grapeMap[color] ? [...tree.grapeMap[color].varietals] : [];
  const rows = varietals.map((v) => `
    <button class="search-row" data-act="varietal" data-varietal="${escapeHtml(v)}" type="button">
      <span class="row-icon">${icon("glass")}</span>
      <span class="row-main"><strong>${escapeHtml(v)}</strong><small>${escapeHtml(color)}</small></span>
      <span class="row-chevron">›</span>
    </button>`).join("");
  return `<div class="search-groups"><p class="search-crumb">${escapeHtml(color)}</p>${rows}</div>`;
}

function classificationHTML() {
  const tree = window.taxonomy.buildTree(bottles);
  const classes = Object.keys(tree.classMap);
  const rows = classes.map((c) => `
    <button class="search-row" data-act="classification" data-classification="${escapeHtml(c)}" type="button">
      <span class="row-icon">${icon("medal")}</span>
      <span class="row-main"><strong>${escapeHtml(c)}</strong><small>${tree.classMap[c]} wine${tree.classMap[c] === 1 ? "" : "s"}</small></span>
      <span class="row-chevron">›</span>
    </button>`).join("");
  return `<div class="search-groups">${rows}</div>`;
}

function vintageHTML() {
  const tree = window.taxonomy.buildTree(bottles);
  const vintages = Object.keys(tree.vintageMap).sort((a, b) => b - a);
  const rows = vintages.map((v) => `
    <button class="search-row" data-act="vintage" data-vintage="${escapeHtml(v)}" type="button">
      <span class="row-icon">${icon("calendar")}</span>
      <span class="row-main"><strong>${escapeHtml(v)}</strong><small>${tree.vintageMap[v]} wine${tree.vintageMap[v] === 1 ? "" : "s"}</small></span>
      <span class="row-chevron">›</span>
    </button>`).join("");
  return `<div class="search-groups">${rows}</div>`;
}

function scoreHTML() {
  const opts = [
    { label: "All scores", min: 0 },
    { label: "7 ★ Exceptional", min: 7 },
    { label: "6+ Very good", min: 6 },
    { label: "5+ Good", min: 5 },
    { label: "4+ Average", min: 4 },
    { label: "3+ Okay", min: 3 },
  ];
  const rows = opts.map((o) => `
    <button class="search-row" data-act="score" data-min="${o.min}" type="button">
      <span class="row-icon">${icon("star")}</span>
      <span class="row-main"><strong>${o.label}</strong></span>
      <span class="row-chevron">›</span>
    </button>`).join("");
  return `<div class="search-groups">${rows}</div>`;
}

function dateHTML() {
  return `
    <div class="search-date">
      <label class="field"><span>From</span><input type="date" id="dateFrom"></label>
      <label class="field"><span>To</span><input type="date" id="dateTo"></label>
      <button class="save-btn" data-act="date" id="dateApply" type="button">Apply</button>
    </div>`;
}

function resultsHTML(list, value) {
  if (!list.length) {
    return `<div class="empty"><div class="empty-icon">🍷</div><h2>No wines</h2><p>No bottles match this selection.</p></div>`;
  }
  const cards = list.map((b) => `
    <button class="search-thumb" data-open="${b.id}" type="button">
      <img src="${b.photo}" alt="${escapeHtml(b.name)}" loading="lazy">
      <span class="thumb-name">${escapeHtml(b.name)}</span>
      <span class="thumb-meta">${b.vintage || ""} · ${b.score || "–"}/7</span>
    </button>`).join("");
  return `
    <div class="search-results-head">
      <span class="search-crumb">${escapeHtml(value)}</span>
      <span class="results-count">${list.length} wine${list.length === 1 ? "" : "s"}</span>
    </div>
    <div class="search-thumbs">${cards}</div>`;
}

function renderSearchView() {
  const view = searchStack[searchStack.length - 1];
  if (!view) return;
  let html = "";
  if (view.type === "groups") html = groupsHTML();
  else if (view.type === "origin") html = originCountriesHTML();
  else if (view.type === "origin-regions") html = originRegionsHTML(view.country);
  else if (view.type === "grape") html = grapeColorsHTML();
  else if (view.type === "grape-varietals") html = grapeVarietalsHTML(view.color);
  else if (view.type === "classification") html = classificationHTML();
  else if (view.type === "vintage") html = vintageHTML();
  else if (view.type === "score") html = scoreHTML();
  else if (view.type === "date") html = dateHTML();
  else if (view.type === "results") html = resultsHTML(view.bottles, view.value);
  searchScreenBody.innerHTML = html;
}

searchScreenBody.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act],[data-open],[data-apply]");
  if (!el) return;
  const act = el.dataset.act;
  if (act === "group") {
    searchStack.push({ type: el.dataset.kind });
    renderSearchView();
    return;
  }
  if (act === "country") {
    searchStack.push({ type: "origin-regions", country: el.dataset.country });
    renderSearchView();
    return;
  }
  if (act === "region") {
    const v = el.dataset.region;
    searchStack.push({ type: "results", value: v, bottles: window.taxonomy.matchingBottles(bottles, "origin_region", v) });
    renderSearchView();
    return;
  }
  if (act === "color") {
    searchStack.push({ type: "grape-varietals", color: el.dataset.color });
    renderSearchView();
    return;
  }
  if (act === "varietal") {
    const v = el.dataset.varietal;
    searchStack.push({ type: "results", value: v, bottles: window.taxonomy.matchingBottles(bottles, "grape_varietal", v) });
    renderSearchView();
    return;
  }
  if (act === "classification") {
    const v = el.dataset.classification;
    searchStack.push({ type: "results", value: v, bottles: window.taxonomy.matchingBottles(bottles, "classification", v) });
    renderSearchView();
    return;
  }
  if (act === "vintage") {
    const v = el.dataset.vintage;
    searchStack.push({ type: "results", value: v + " vintage", bottles: window.taxonomy.matchingBottles(bottles, "vintage", v) });
    renderSearchView();
    return;
  }
  if (act === "score") {
    const min = Number(el.dataset.min);
    const list = bottles.filter((b) => (b.score || 0) >= min);
    searchStack.push({ type: "results", value: min ? "Score ≥ " + min : "All scores", bottles: list });
    renderSearchView();
    return;
  }
  if (act === "date") {
    const from = document.getElementById("dateFrom").value;
    const to = document.getElementById("dateTo").value;
    const fb = from ? Date.parse(from) : 0;
    const tb = to ? Date.parse(to) + 86400000 : Infinity;
    const list = bottles.filter((b) => {
      const c = b.createdAt != null ? b.createdAt : b.id;
      return c >= fb && c <= tb;
    });
    searchStack.push({ type: "results", value: "Date added", bottles: list });
    renderSearchView();
    return;
  }
  if (act === "keyword") {
    const kwInput = document.getElementById("keywordInput");
    const kw = (kwInput ? kwInput.value : "").trim().toLowerCase();
    if (!kw) return;
    const list = bottles.filter((b) => {
      const name = (b.name || "").toLowerCase();
      const summary = (b.summary || "").toLowerCase();
      return name.includes(kw) || summary.includes(kw);
    });
    searchStack.push({ type: "results", value: "Keyword: " + kw, bottles: list });
    renderSearchView();
    return;
  }
  const oid = el.dataset.open;
  if (oid) {
    const b = bottles.find((x) => String(x.id) === String(oid));
    if (b) openDetail(b);
  }
});

// ---- Init: load from IndexedDB, seed samples on first run ----
const LEGACY_BASE = 1600000000000; // ~Sep 2020, base for records that predate createdAt
const ONE_DAY = 86400000;

// ---- Auth (Clerk) ----
// Paste your Clerk publishable key here (from https://dashboard.clerk.com).
// Leave empty to run in local-only mode (no cloud sync).
const CLERK_PUBLISHABLE_KEY = "pk_test_b3JnYW5pYy1zcXVpcnJlbC0xNC5jbGVyay5hY2NvdW50cy5kZXYk";

let appStarted = false;
let authToken = null;
window.getAuthToken = () => authToken;

function showAuthOverlay(show) {
  const el = document.getElementById("authOverlay");
  if (el) el.hidden = !show;
}

function updateAccountUI(user) {
  const status = document.getElementById("accountStatus");
  const btn = document.getElementById("signOutBtn");
  if (status) {
    status.textContent = user
      ? "Signed in as " + (user.primaryEmailAddress?.emailAddress || user.id)
      : "Not signed in";
  }
  if (btn) btn.hidden = !user;
}

function loadClerkScript() {
  return new Promise((resolve, reject) => {
    // Clerk v6: the browser build (clerk.browser.js) is the core client only —
    // the UI components live in the separate @clerk/ui browser bundle, which
    // registers window.__internal_ClerkUICtor. We load both, then pass that
    // constructor to Clerk.load({ clerkUICtor }) so mountSignIn works.
    // (v5 is rejected by the instance with "outdated Clerk version".)
    window.__clerk_publishable_key = CLERK_PUBLISHABLE_KEY;
    const loaded = () => {
      if (window.Clerk && window.__internal_ClerkUICtor) return resolve();
      // wait a tick for both scripts to finish
      setTimeout(() => {
        if (window.Clerk && window.__internal_ClerkUICtor) resolve();
        else reject(new Error("Failed to load Clerk UI"));
      }, 50);
    };
    if (window.Clerk && window.__internal_ClerkUICtor) return resolve();
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/@clerk/clerk-js@6/dist/clerk.browser.js";
    s.onload = () => {
      const ui = document.createElement("script");
      ui.src = "https://cdn.jsdelivr.net/npm/@clerk/ui@1/dist/ui.browser.js";
      ui.onload = loaded;
      ui.onerror = () => reject(new Error("Failed to load Clerk UI"));
      document.head.appendChild(ui);
    };
    s.onerror = () => reject(new Error("Failed to load Clerk"));
    document.head.appendChild(s);
  });
}

async function initClerk() {
  if (!CLERK_PUBLISHABLE_KEY) return false;
  try {
    await loadClerkScript();
    await window.Clerk.load({ clerkUICtor: window.__internal_ClerkUICtor });
  } catch (_) {
    return false;
  }
  window.Clerk.addListener(({ user }) => {
    if (user) {
      showAuthOverlay(false);
      updateAccountUI(user);
      // Wait for the session token BEFORE init() so the first remote fetch
      // carries the Bearer token. Otherwise init() fetches with authToken=null,
      // the Worker returns 401, and the app silently falls back to local
      // (seeding samples instead of showing the user's cloud records).
      const startApp = () => {
        if (!appStarted) { appStarted = true; init(); }
      };
      window.Clerk.session.getToken().then((t) => {
        authToken = t || null;
        startApp();
      }).catch(() => { authToken = null; startApp(); });
    } else {
      authToken = null;
      updateAccountUI(null);
      showAuthOverlay(true);
      // Give the Clerk client a moment to fully hydrate the SignIn component
      // before mounting — mounting too early can leave the social buttons
      // (Continue with Google) without active handlers on the very first tap.
      setTimeout(() => {
        const host = document.getElementById("clerk-signin");
        if (host && !host.firstElementChild) {
          try {
            window.Clerk.mountSignIn(host);
          } catch (_) {}
        }
      }, 400);
    }
  });
  return true;
}

const signOutBtn = document.getElementById("signOutBtn");
if (signOutBtn) {
  signOutBtn.addEventListener("click", async () => {
    try { await window.Clerk.signOut(); } catch (_) {}
  });
}

// ---- Offline support ----
function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}
let offlineBanner = null;
function ensureOfflineBanner() {
  if (offlineBanner) return offlineBanner;
  offlineBanner = document.createElement("div");
  offlineBanner.id = "offlineBanner";
  offlineBanner.textContent = "Offline — showing saved wines";
  document.body.appendChild(offlineBanner);
  return offlineBanner;
}
function updateOfflineUI() {
  ensureOfflineBanner().classList.toggle("show", isOffline());
}
window.addEventListener("online", updateOfflineUI);
window.addEventListener("offline", updateOfflineUI);

async function bootstrap() {
  updateOfflineUI();
  const usingClerk = await initClerk();
  if (usingClerk) return; // init() runs after sign-in
  showAuthOverlay(false);
  init();
}

async function init() {
  try {
    bottles = await window.db.getAllBottles();
  } catch (err) {
    bottles = [];
  }

  // Backfill a date for older records that predate the createdAt field, so
  // every card can show one. Deterministic from id → stable ordering.
  for (const b of bottles) {
    if (b.createdAt == null) {
      b.createdAt = LEGACY_BASE + (b.id || 0) * ONE_DAY;
    }
  }

  if (bottles.length === 0) {
    bottles = SAMPLE_BOTTLES.map((b) => ({ ...b }));
    for (const b of bottles) {
      try {
        await window.db.addBottle(b);
      } catch (err) {
        /* ignore seeding errors */
      }
    }
  }

  const numericIds = bottles.map((b) => b.id).filter((id) => typeof id === "number" && !isNaN(id));
  nextId = (numericIds.length ? Math.max(...numericIds) : 0) + 1;
  setScore(5);
  showHome();
}

// ---- PWA install banner + Settings install button ----
const installBanner = document.getElementById("installBanner");
const installBtn = document.getElementById("installBtn");
const installDismiss = document.getElementById("installDismiss");
const installHint = document.getElementById("installHint");
const installSettingsBtn = document.getElementById("installSettingsBtn");
const installSettingsLabel = document.getElementById("installSettingsLabel");
const installSettingsHint = document.getElementById("installSettingsHint");
const installHomeBtn = document.getElementById("installHomeBtn");
const installHomeLabel = document.getElementById("installHomeLabel");
const installHomeHint = document.getElementById("installHomeHint");

let deferredPrompt = null;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone =
  window.matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone === true;

function updateInstallSettingsUI() {
  if (!installSettingsBtn) return;
  if (isStandalone) {
    installSettingsLabel.textContent = "Love Wine is installed";
    installSettingsHint.textContent = "You can open it from your home screen anytime.";
    installSettingsBtn.classList.add("installed");
    installSettingsBtn.disabled = true;
  } else if (isIOS) {
    installSettingsLabel.textContent = "How to install Love Wine";
    installSettingsHint.textContent = "In Safari, tap Share → “Add to Home Screen”.";
  } else {
    installSettingsLabel.textContent = "Install Love Wine as an app";
    installSettingsHint.textContent = "Add it to your home screen for one-tap access.";
  }
}

function updateInstallHomeUI() {
  if (!installHomeBtn) return;
  if (isStandalone) {
    installHomeBtn.hidden = true;
  } else if (isIOS) {
    installHomeLabel.textContent = "How to install Love Wine";
    installHomeHint.textContent = "In Safari, tap Share → “Add to Home Screen”.";
  } else {
    installHomeLabel.textContent = "Install Love Wine";
    installHomeHint.textContent = "Add it to your home screen for one-tap access.";
  }
}

function showInstallBanner() {
  if (!isStandalone) installBanner.hidden = false;
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installHint.textContent = "Install as an app on this device";
  showInstallBanner();
  updateInstallSettingsUI();
  updateInstallHomeUI();
});

installBtn.addEventListener("click", async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") installBanner.hidden = true;
    deferredPrompt = null;
  } else if (isIOS) {
    installHint.textContent =
      "Tap the Share button in Safari, then choose “Add to Home Screen”.";
    installBtn.hidden = true;
    installDismiss.textContent = "Got it";
  }
});

installHomeBtn.addEventListener("click", async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      installBanner.hidden = true;
      updateInstallHomeUI();
    }
    deferredPrompt = null;
  } else if (isIOS && !isStandalone) {
    installHomeLabel.textContent = "How to install Love Wine";
    installHomeHint.textContent =
      "In Safari, tap the Share button, then choose “Add to Home Screen”.";
  } else {
    installHomeHint.textContent =
      "Your browser didn't offer an install prompt here. In your browser menu, choose “Add to Home Screen” or “Install app”.";
  }
});

// ---- Banner selfie / profile photo ----
installSettingsBtn.addEventListener("click", async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      installBanner.hidden = true;
      updateInstallSettingsUI();
      updateInstallHomeUI();
    }
    deferredPrompt = null;
  } else if (isIOS && !isStandalone) {
    installSettingsLabel.textContent = "How to install Love Wine";
    installSettingsHint.textContent =
      "In Safari, tap the Share button, then choose “Add to Home Screen”.";
  } else {
    installSettingsHint.textContent =
      "Your browser didn't offer an install prompt here. In your browser menu, choose “Add to Home Screen” or “Install app”.";
  }
});

installDismiss.addEventListener("click", () => {
  installBanner.hidden = true;
});

window.addEventListener("appinstalled", () => {
  installBanner.hidden = true;
  updateInstallSettingsUI();
  updateInstallHomeUI();
});

if (isIOS && !isStandalone) {
  installHint.textContent = "Tap Share → Add to Home Screen";
  installBtn.textContent = "How to install";
  showInstallBanner();
}

updateInstallSettingsUI();
updateInstallHomeUI();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// ---- Share app ----
function showToast(msg) {
  let t = document.getElementById("toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.className = "toast";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.remove("show"), 2200);
}

const shareBtn = document.getElementById("shareBtn");
shareBtn.addEventListener("click", async () => {
  const shareData = {
    title: "Love Wine",
    text: "Check out my wine journal 🍷",
    url: location.href,
  };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
    } catch (err) {
      /* user cancelled */
    }
  } else {
    try {
      await navigator.clipboard.writeText(location.href);
      showToast("Link copied to clipboard");
    } catch (err) {
      prompt("Copy this link:", location.href);
    }
  }
});

bootstrap();
