#!/usr/bin/env node
/**
 * Public (non-hotel) Italy bidet crawl.
 * Keeps a row only when the fetched page explicitly names a bidet, washlet,
 * doccetta igienica, Japanese toilet, or handheld sprayer at a named venue.
 * Hotels, B&Bs, apartments, and product shops are dropped.
 *
 *   node scripts/crawl-italy-public.cjs --minutes=25
 *   node scripts/crawl-italy-public.cjs --minutes=25 --import
 */
const fs = require('fs');
const path = require('path');
const {
  sleep,
  fetchText,
  extractUrlsFromSearch,
  looksLikeShop,
} = require('./lib/africa-web.cjs');
const { inferType } = require('./lib/infer-type.cjs');
const { readSeed, writeSeed } = require('./lib/bidet-seed.cjs');
const { mergeIntoSeed } = require('./lib/seed-merge.cjs');

const MINUTES = Number((process.argv.find((a) => a.startsWith('--minutes=')) || '--minutes=25').split('=')[1]);
const DO_IMPORT = process.argv.includes('--import');
const RESET = process.argv.includes('--reset');

const OUT = path.join(__dirname, '../data/italy-public-crawl-bidets.json');
const STATE = path.join(__dirname, '../data/italy-public-crawl-state.json');
const CACHE = path.join(__dirname, '../data/italy-public-geocode-cache.json');

const CITIES = [
  'Roma', 'Milano', 'Firenze', 'Venezia', 'Napoli', 'Bologna', 'Torino',
  'Verona', 'Genova', 'Palermo', 'Bari', 'Padova', 'Pisa', 'Siena',
];

const HOTEL_RE =
  /\b(hotel|albergo|motel|resort|hostel|ostello|b&b|bed and breakfast|affittacamere|appartament|airbnb|suite|agriturismo|pensione)\b/i;

const BIDET_RE =
  /\bbidet\b|\bwashlet\b|\bneorest\b|\baquaclean\b|\bsensia\b|\bsensowash\b|\bcleanet\b|\bdoccetta igienica\b|\bdoccetta bidet\b|\bwc giapponese\b|\bwater giapponese\b|\bshattaf\b|\bshataf\b|\bhandheld (?:bidet|sprayer)\b|\bbidet shower\b|\bbidet sprayer\b/i;

const NEG_RE =
  /\bsenza bidet\b|\bno bidet\b|\bnon (?:c['’e]|ha|aveva) (?:il )?bidet\b|\bthere (?:is|was) no bidet\b|\bwithout a bidet\b/i;

const SHOP_RE =
  /aggiungi al carrello|add to cart|in magazzino|spedizione gratuita|prezzo|acquista|comprare|rubinetto|miscelatore|sanitari in vendita/i;

function queries(city) {
  return [
    `"bidet" (ristorante OR bar OR pizzeria OR sushi OR caffe) bagno ${city} -hotel -albergo`,
    `"doccetta" (bidet OR igienica) (ristorante OR bar OR bagno) ${city} -hotel`,
    `"wc giapponese" OR "water giapponese" OR washlet (ristorante OR sushi OR bar) ${city}`,
    `"AquaClean" OR "WASHLET" OR "Sensia" (ristorante OR showroom OR museo OR aeroporto) ${city}`,
    `"bidet" (restaurant OR cafe OR sushi) bathroom ${city} Italy -hotel`,
    `"shattaf" OR "handheld bidet" OR "japanese toilet" (restaurant OR mosque OR airport) ${city} Italy`,
    `"bidet" (moschea OR mosque) ${city} Italia`,
  ];
}

function loadJson(p, fb) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fb;
  }
}
function saveJson(p, o) {
  fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');
}

function plain(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function evidence(html) {
  const text = plain(html);
  if (!BIDET_RE.test(text)) return '';
  const parts = text.split(/(?<=[.!?])\s+/);
  for (const s of parts) {
    if (s.length < 20 || s.length > 320) continue;
    if (!BIDET_RE.test(s)) continue;
    if (NEG_RE.test(s)) continue;
    if (SHOP_RE.test(s) && !/\b(bagno|bagni|toilet|bathroom|ristorante|restaurant)\b/i.test(s)) continue;
    return s.trim();
  }
  return '';
}

async function searchWeb(q) {
  const engines = [
    () =>
      fetchText('https://lite.duckduckgo.com/lite/', {
        lang: 'it',
        method: 'POST',
        body: { q },
        extraHeaders: { Referer: 'https://lite.duckduckgo.com/' },
      }),
    () => fetchText('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { lang: 'it' }),
    () => fetchText('https://www.bing.com/search?q=' + encodeURIComponent(q) + '&setlang=it', { lang: 'it' }),
  ];
  for (const fn of engines) {
    try {
      const html = await fn();
      const urls = extractUrlsFromSearch(html).filter(
        (u) =>
          /^https?:/i.test(u) &&
          !/duckduckgo|bing\.|google\.|facebook|instagram|amazon|ebay|youtube|pinterest/i.test(u)
      );
      if (urls.length) return urls;
    } catch {
      /* next */
    }
    await sleep(400);
  }
  return [];
}

function photon(q, cache) {
  const key = `it|${q}`;
  if (cache[key]) return Promise.resolve(cache[key]);
  const https = require('https');
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=1&lang=en&countrycodes=it`;
  return new Promise((resolve) => {
    https
      .get(url, { headers: { 'User-Agent': 'BidetBud/1.0 (https://bidetbud.com)' } }, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => {
          try {
            const f = JSON.parse(d).features?.[0];
            if (!f) return resolve(null);
            const p = f.properties || {};
            if (p.country && !/italy|italia/i.test(p.country)) return resolve(null);
            const hit = {
              latitude: String(f.geometry.coordinates[1]),
              longitude: String(f.geometry.coordinates[0]),
              address: [p.name, p.street, p.housenumber, p.city, p.state, p.country]
                .filter(Boolean)
                .join(', '),
              city: p.city || p.name || '',
              name: p.name || '',
            };
            cache[key] = hit;
            resolve(hit);
          } catch {
            resolve(null);
          }
        });
      })
      .on('error', () => resolve(null));
  });
}

function pageName(html, url) {
  const og = html.match(/property="og:title"\s+content="([^"]+)"/i);
  const title = html.match(/<title[^>]*>([^<]+)/i);
  const raw = (og && og[1]) || (title && title[1]) || '';
  return raw
    .replace(/&amp;/g, '&')
    .replace(/\s*[-|].*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || url;
}

async function main() {
  if (RESET) {
    for (const p of [OUT, STATE, CACHE]) {
      try { fs.unlinkSync(p); } catch { /* ok */ }
    }
  }

  const end = Date.now() + MINUTES * 60 * 1000;
  let rows = loadJson(OUT, []);
  const state = loadJson(STATE, { ci: 0, qi: 0, queue: [], seen: {} });
  const cache = loadJson(CACHE, {});
  const seenUrl = new Set(rows.map((r) => r.sourceUrl));

  process.stderr.write(`Italy public crawl: ${CITIES.length} cities, ${MINUTES} min, ${rows.length} already saved\n`);

  while (Date.now() < end) {
    if (!state.queue.length) {
      const city = CITIES[state.ci];
      if (!city) break;
      const q = queries(city)[state.qi];
      if (!q) {
        state.ci++;
        state.qi = 0;
        continue;
      }
      process.stderr.write(`Search: ${q}\n`);
      const urls = await searchWeb(q);
      state.qi++;
      for (const u of urls.slice(0, 8)) {
        if (!state.seen[u]) {
          state.queue.push({ url: u, city });
          state.seen[u] = 1;
        }
      }
      saveJson(STATE, state);
      await sleep(700);
      continue;
    }

    const job = state.queue.shift();
    if (!job || seenUrl.has(job.url)) continue;
    try {
      const html = await fetchText(job.url, { lang: 'it' });
      if (looksLikeShop(html) || SHOP_RE.test(plain(html).slice(0, 500))) continue;
      const quote = evidence(html);
      if (!quote) continue;
      const name = pageName(html, job.url);
      if (HOTEL_RE.test(name) || HOTEL_RE.test(quote)) continue;
      const geo = await photon(`${name} ${job.city} Italy`, cache);
      if (!geo) continue;
      const lat = Number(geo.latitude);
      const lon = Number(geo.longitude);
      if (!(lat >= 35.4 && lat <= 47.2 && lon >= 6.5 && lon <= 18.7)) continue;
      const typeGuess = inferType({ name, address: geo.address || '' });
      if (typeGuess === 'hotel') continue;
      const type = typeGuess === 'mosque' ? 'mosque' : typeGuess === 'public' ? 'public' : 'restaurant';
      const row = {
        name,
        address: geo.address || '',
        latitude: geo.latitude,
        longitude: geo.longitude,
        city: geo.city || job.city,
        country: 'Italy',
        type,
        bidetStatus: /washlet|aquaclean|sensia|sensowash|cleanet|neorest|wc giapponese|water giapponese/i.test(quote)
          ? 'warmed'
          : 'internet',
        bidetType: /washlet|wc giapponese|water giapponese|aquaclean|sensia/i.test(quote)
          ? 'Washlet / electronic bidet seat'
          : /doccetta|shattaf|handheld|sprayer/i.test(quote)
            ? 'Handheld sprayer'
            : 'Bidet',
        sourceUrl: job.url,
        sourceQuote: quote.slice(0, 260),
        verifiedMethod: 'web-source',
        access: 'public',
      };
      rows.push(row);
      seenUrl.add(job.url);
      saveJson(OUT, rows);
      saveJson(CACHE, cache);
      process.stderr.write(`  + ${row.name} (${row.city}) :: ${row.sourceQuote.slice(0, 120)}\n`);
    } catch {
      /* skip */
    }
    await sleep(250);
    saveJson(STATE, state);
  }

  saveJson(OUT, rows);
  saveJson(STATE, state);
  saveJson(CACHE, cache);
  console.log(`Italy public crawl done: ${rows.length} candidate rows`);

  if (DO_IMPORT && rows.length) {
    const existing = readSeed();
    const { merged, added, skipped } = mergeIntoSeed(existing, rows, {
      accept: (row) =>
        row.country === 'Italy' &&
        row.access === 'public' &&
        row.type !== 'hotel' &&
        !!row.sourceQuote &&
        BIDET_RE.test(row.sourceQuote) &&
        !NEG_RE.test(row.sourceQuote) &&
        !HOTEL_RE.test(row.name || ''),
    });
    writeSeed(merged);
    console.log(`Import: +${added} new (${skipped} skipped). Seed ${merged.length}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
