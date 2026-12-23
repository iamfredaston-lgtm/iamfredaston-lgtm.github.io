// taxonomy.js — normalized wine taxonomy derived from bottle data.
// Provides the category tree used by the Search Wine Library screen, plus the
// vocabulary used to auto-register new subcategories discovered by web search.

(function () {
  // Map grape/varietal -> color family.
  const GRAPE_COLORS = {
    "chardonnay": "White",
    "sauvignon blanc": "White",
    "riesling": "White",
    "pinot grigio": "White",
    "pinot gris": "White",
    "semillon": "White",
    "viognier": "White",
    "chenin blanc": "White",
    "albariño": "White",
    "gewürztraminer": "White",
    "muscat": "White",
    "vermentino": "White",
    "grüner veltliner": "White",
    "white blend": "White",
    "blanc": "White",
    "pinot noir": "Red",
    "cabernet sauvignon": "Red",
    "merlot": "Red",
    "syrah": "Red",
    "shiraz": "Red",
    "grenache": "Red",
    "tempranillo": "Red",
    "malbec": "Red",
    "zinfandel": "Red",
    "nebbiolo": "Red",
    "sangiovese": "Red",
    "barbera": "Red",
    "dolcetto": "Red",
    "gamay": "Red",
    "carignan": "Red",
    "petit verdot": "Red",
    "red blend": "Red",
    "rosé": "Rosé",
    "rose": "Rosé",
    "sparkling": "Sparkling",
    "champagne": "Sparkling",
    "prosecco": "Sparkling",
    "cava": "Sparkling",
  };

  const KNOWN_COUNTRIES = [
    "france", "italy", "italia", "spain", "españa", "germany", "deutschland",
    "portugal", "usa", "united states", "australia", "new zealand", "argentina",
    "chile", "south africa", "austria", "greece", "hungary", "croatia",
    "slovenia", "switzerland", "canada", "england", "uruguay", "brazil",
    "lebanon", "japan", "mexico", "romania", "georgia", "israel", "china",
  ];

  function norm(s) {
    return String(s || "").trim().toLowerCase();
  }

  function grapeColor(grape) {
    if (!grape) return null;
    const g = norm(grape);
    if (GRAPE_COLORS[g]) return GRAPE_COLORS[g];
    if (/(pinot noir|cabernet|merlot|syrah|shiraz|grenache|tempranillo|malbec|zinfandel|nebbiolo|sangiovese|barbera|dolcetto|gamay|carignan|petit verdot|red)/.test(g)) {
      return "Red";
    }
    if (/(chardonnay|sauvignon|riesling|pinot grigio|pinot gris|semillon|viognier|chenin|albari|gewürz|muscat|vermentino|grüner|white|blanc)/.test(g)) {
      return "White";
    }
    return null;
  }

  // Parse free-text origin "Burgundy, France" -> { region, country }.
  function parseOrigin(origin) {
    if (!origin) return { region: null, country: null };
    const parts = String(origin).split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return { region: null, country: null };
    if (parts.length >= 2) {
      return { region: parts[0], country: parts[parts.length - 1] };
    }
    const t = norm(parts[0]);
    if (KNOWN_COUNTRIES.includes(t)) return { region: null, country: parts[0] };
    return { region: parts[0], country: null };
  }

  // Build the full category tree from the live bottle list.
  function buildTree(bottles) {
    const originMap = {};
    const grapeMap = {};
    const classMap = {};
    const vintageMap = {};
    for (const b of bottles) {
      const { region, country } = parseOrigin(b.region || b.origin);
      if (country) {
        if (!originMap[country]) originMap[country] = { regions: new Set() };
        if (region) originMap[country].regions.add(region);
      } else if (region) {
        if (!originMap.__orphan) originMap.__orphan = { regions: new Set() };
        originMap.__orphan.regions.add(region);
      }
      const grape = b.type || b.grape;
      const color = grapeColor(grape);
      if (color && grape) {
        if (!grapeMap[color]) grapeMap[color] = { varietals: new Set() };
        grapeMap[color].varietals.add(grape);
      } else if (grape) {
        if (!grapeMap.Other) grapeMap.Other = { varietals: new Set() };
        grapeMap.Other.varietals.add(grape);
      }
      if (b.classification) {
        classMap[b.classification] = (classMap[b.classification] || 0) + 1;
      }
      if (b.vintage != null && b.vintage !== "") {
        vintageMap[b.vintage] = (vintageMap[b.vintage] || 0) + 1;
      }
    }
    return { originMap, grapeMap, classMap, vintageMap };
  }

  function matchingBottles(bottles, kind, value) {
    const v = norm(value);
    return bottles.filter((b) => {
      if (kind === "origin_country") {
        return norm(parseOrigin(b.region || b.origin).country) === v;
      }
      if (kind === "origin_region") {
        return norm(parseOrigin(b.region || b.origin).region) === v;
      }
      if (kind === "grape_color") {
        return grapeColor(b.type || b.grape) === value;
      }
      if (kind === "grape_varietal") {
        return norm(b.type || b.grape) === v;
      }
      if (kind === "classification") {
        return norm(b.classification) === v;
      }
      if (kind === "vintage") {
        return String(b.vintage) === String(value);
      }
      return false;
    });
  }

  window.taxonomy = {
    grapeColor,
    parseOrigin,
    buildTree,
    matchingBottles,
    GRAPE_COLORS,
  };
})();
