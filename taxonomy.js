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

  // Known wine regions -> their country. Lets a lone "Burgundy" (no country in
  // the origin text) still nest under France instead of appearing at the top
  // level with the countries.
  const KNOWN_REGIONS = {
    "burgundy": "france", "bourgogne": "france", "bordeaux": "france",
    "champagne": "france", "loire": "france", "alsace": "france",
    "rhône": "france", "rhone": "france", "provence": "france",
    "languedoc": "france", "beaujolais": "france", "cognac": "france",
    "jura": "france", "savoie": "france", "sancerre": "france",
    "chablis": "france", "côte du rhône": "france", "cotes du rhone": "france",
    "tuscany": "italy", "toscana": "italy", "piedmont": "italy",
    "piemonte": "italy", "veneto": "italy", "sicily": "italy",
    "puglia": "italy", "lombardy": "italy", "campania": "italy",
    "alto adige": "italy", "friuli": "italy", "chianti": "italy",
    "barolo": "italy", "barbaresco": "italy", "valpolicella": "italy",
    "rioja": "spain", "ribera del duero": "spain", "priorat": "spain",
    "penedès": "spain", "penedes": "spain", "rías baixas": "spain",
    "rias baixas": "spain", "jerez": "spain", "cava": "spain",
    "mosel": "germany", "rheingau": "germany", "pfalz": "germany",
    "baden": "germany", "franconia": "germany",
    "douro": "portugal", "alentejo": "portugal", "vinho verde": "portugal",
    "napa valley": "usa", "sonoma": "usa", "willamette": "usa",
    "walla walla": "usa", "finger lakes": "usa", "santa barbara": "usa",
    "barossa": "australia", "yarra valley": "australia", "hunter valley": "australia",
    "marlborough": "new zealand", "central otago": "new zealand",
    "hawke's bay": "new zealand", "mendoza": "argentina",
    "maipo": "chile", "colchagua": "chile", "casablanca": "chile",
    "stellenbosch": "south africa", "swartland": "south africa",
  };

  function norm(s) {
    return String(s || "").trim().toLowerCase();
  }

  // Words that stay lowercase mid-name (e.g. "Côte du Rhône").
  const SMALL_WORDS = new Set([
    "de", "du", "des", "la", "le", "les", "el", "los", "las",
    "di", "del", "della", "e", "y", "et", "of", "the",
  ]);

  // Canonical display form: "france"/"FRANCE"/"France" -> "France",
  // "burgundy" -> "Burgundy", "côte du rhône" -> "Côte du Rhône".
  // Merges case variants so the origin tree doesn't show duplicates.
  function canonical(s) {
    const t = String(s || "").trim();
    if (!t) return t;
    return t.split(/\s+/).map((w, i) => {
      const wl = w.toLowerCase();
      if (i > 0 && SMALL_WORDS.has(wl)) return wl;
      return w.split("'").map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p)).join("'");
    }).join(" ");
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

  // Parse free-text origin "Volnay, Burgundy, France" -> { country, region, village }.
  // Order is most-specific first: village, region, country. Returns nulls for
  // missing parts. A lone region (e.g. "Burgundy") infers its country from
  // KNOWN_REGIONS so it nests under the right country.
  function parseOrigin(origin) {
    const none = { country: null, region: null, village: null };
    if (!origin) return none;
    const parts = String(origin).split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return none;

    // Country = the last part if it's a known country, else any part that is.
    let country = null;
    let rest = parts.slice();
    if (KNOWN_COUNTRIES.includes(norm(parts[parts.length - 1]))) {
      country = parts[parts.length - 1];
      rest = parts.slice(0, -1);
    } else {
      const idx = parts.findIndex((p) => KNOWN_COUNTRIES.includes(norm(p)));
      if (idx >= 0) {
        country = parts[idx];
        rest = parts.filter((_, i) => i !== idx);
      }
    }

    // No explicit country but the least-specific part is a known region -> infer.
    if (!country && rest.length && KNOWN_REGIONS[norm(rest[rest.length - 1])]) {
      country = KNOWN_REGIONS[norm(rest[rest.length - 1])];
    }

    // Remaining parts, least-specific last: region = last, village = the rest.
    let region = null;
    let village = null;
    if (rest.length >= 2) {
      region = rest[rest.length - 1];
      village = rest.slice(0, -1).join(", ");
    } else if (rest.length === 1) {
      region = rest[0];
    }
    // Canonicalize (title-case) so "France", "france", "FRANCE" all merge.
    return {
      country: country ? canonical(country) : null,
      region: region ? canonical(region) : null,
      village: village ? canonical(village) : null,
    };
  }

  // Build the full category tree from the live bottle list.
  function buildTree(bottles) {
    const originMap = {};
    const grapeMap = {};
    const classMap = {};
    const vintageMap = {};
    for (const b of bottles) {
      const { country, region, village } = parseOrigin(b.region || b.origin);
      if (country) {
        if (!originMap[country]) originMap[country] = { regions: {} };
        if (region) {
          if (!originMap[country].regions[region]) originMap[country].regions[region] = new Set();
          if (village) originMap[country].regions[region].add(village);
        }
      } else if (region) {
        if (!originMap.__orphan) originMap.__orphan = { regions: {} };
        if (!originMap.__orphan.regions[region]) originMap.__orphan.regions[region] = new Set();
        if (village) originMap.__orphan.regions[region].add(village);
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
      if (kind === "origin_village") {
        return norm(parseOrigin(b.region || b.origin).village) === v;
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
