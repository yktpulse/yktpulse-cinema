/**
 * YKTPULSE Cinema — Vercel proxy for the public-domain video catalogue.
 * Mirrors the former Cloudflare Worker without changing player behavior.
 */
const ORIGIN = "https://yktpulse.github.io";
const HEADERS = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin",
  "Content-Type": "application/json; charset=utf-8"
};
const PD_MARK = /creativecommons\.org\/(?:publicdomain\/mark\/1\.0|licenses\/publicdomain)\/?/i;
const VIDEO_FORMAT = /mpeg4|h\.?264|matroska|quicktime|webm|mpeg movie|avi|ogg video/i;
const clean = value => String(value || "").normalize("NFKC").toLocaleLowerCase("ru").replace(/[ё]/g,"е").replace(/\s*\(\d{4}\)\s*/g," ").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const titleMatches = (title, aliases) => {
  const normalized = clean(title);
  return aliases.some(alias => normalized === alias || normalized.startsWith(alias + " ") || alias.startsWith(normalized + " "));
};
async function metadataCandidate(identifier, aliases, requestedYear, matchLabel) {
  const response = await fetch("https://archive.org/metadata/" + encodeURIComponent(identifier), {
    headers: { accept: "application/json" }, signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) return null;
  const meta = await response.json(), m = meta?.metadata || {}, license = String(m.licenseurl || "");
  if (!PD_MARK.test(license)) return null;
  const files = Array.isArray(meta.files) ? meta.files : [];
  const videoFiles = files.filter(file => VIDEO_FORMAT.test(String(file.format || "")) && !String(file.name || "").startsWith("__"));
  if (!videoFiles.length) return null;
  const mp4 = videoFiles.filter(file => /\.mp4$/i.test(String(file.name || "")) && /mpeg4|h\.?264/i.test(String(file.format || ""))).sort((a,b) => Number(b.size || 0) - Number(a.size || 0))[0] || null;
  const title = String(m.title || identifier).slice(0, 220);
  const year = String(m.year || "").match(/\b(18|19|20)\d{2}\b/)?.[0] || "";
  if (!titleMatches(title, aliases) || (requestedYear && year && year !== requestedYear)) return null;
  const videoUrl = mp4 ? "https://archive.org/download/" + encodeURIComponent(identifier) + "/" + encodeURIComponent(String(mp4.name)) : "";
  return { identifier, title, year, license, match: matchLabel, videoUrl, playerUrl: "https://archive.org/embed/" + encodeURIComponent(identifier), itemUrl: "https://archive.org/details/" + encodeURIComponent(identifier) };
}
async function mapLimit(items, limit, fn) {
  const out = []; let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; try { out[i] = await fn(items[i]); } catch { out[i] = null; } }
  }));
  return out;
}
export default async function handler(req, res) {
  Object.entries(HEADERS).forEach(([key, value]) => res.setHeader(key, value));
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.headers.origin && req.headers.origin !== ORIGIN) return res.status(403).json({ error: "Origin not allowed" });
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const url = new URL(req.url || "/", "https://" + (req.headers.host || "localhost"));
  const query = (url.searchParams.get("q") || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 100);
  const alternatives = (url.searchParams.get("alt") || "").split("|").map(x => x.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 100)).filter(Boolean);
  const requestedYear = (url.searchParams.get("year") || "").match(/^(18|19|20)\d{2}$/)?.[0] || "";
  const aliases = [...new Set([query, ...alternatives].map(clean).filter(Boolean))];
  if (!aliases.length) return res.status(400).json({ error: "Введите название фильма" });
  try {
    const searches = await Promise.all(aliases.map(async alias => {
      const phrase = 'mediatype:movies AND title:' + JSON.stringify(alias);
      const apiUrl = new URL("https://archive.org/advancedsearch.php");
      apiUrl.searchParams.set("q", phrase);
      for (const field of ["identifier", "title", "year"]) apiUrl.searchParams.append("fl[]", field);
      apiUrl.searchParams.set("rows", "100"); apiUrl.searchParams.set("page", "1"); apiUrl.searchParams.set("output", "json");
      const search = await fetch(apiUrl.toString(), { headers: { accept: "application/json", "user-agent": "YKTPULSE-Cinema/1.3" }, signal: AbortSignal.timeout(5000) });
      if (!search.ok) throw new Error("Internet Archive search unavailable (" + search.status + ")");
      return (await search.json())?.response?.docs || [];
    }));
    const byId = new Map();
    for (const doc of searches.flat()) if (doc.identifier && !byId.has(doc.identifier) && titleMatches(doc.title, aliases) && (!requestedYear || !doc.year || String(doc.year).slice(0,4) === requestedYear)) byId.set(doc.identifier, doc);
    if (aliases.includes("the general") && (!requestedYear || requestedYear === "1926")) {
      for (const [identifier, title] of [["TheGeneral","The General"],["The_General_Buster_Keaton","The General"],["TheGeneral_201312","The General"]]) if (!byId.has(identifier)) byId.set(identifier, { identifier, title, year: "1926" });
    }
    const candidates = [...byId.values()].slice(0, 6);
    const checked = await mapLimit(candidates, 5, doc => metadataCandidate(doc.identifier, aliases, requestedYear, aliases[0] === clean(doc.title) ? "Совпадение по названию" : "Совпадение по каталогу"));
    const results = checked.filter(Boolean).sort((a,b) => Number(!!requestedYear && b.year === requestedYear) - Number(!!requestedYear && a.year === requestedYear)).slice(0, 8);
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300");
    return res.status(200).json({ query, alternatives, year: requestedYear || null, source: "Internet Archive", licensePolicy: "Public Domain Mark only", checked: candidates.length, results });
  } catch (error) {
    return res.status(200).json({ query, alternatives, year: requestedYear || null, source: "Internet Archive", licensePolicy: "Public Domain Mark only", checked: 0, results: [], errors: [String(error?.message || error)], warning: "Каталог открытых фильмов временно недоступен; остальные источники могут работать независимо." });
  }
}
