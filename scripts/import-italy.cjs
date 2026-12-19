#!/usr/bin/env node
/**
 * Import Italy bidet locations - VERIFIED SOURCES ONLY.
 *
 * Do NOT bulk-import mosques, restaurants, or generic restrooms from OSM
 * unless a public source explicitly confirms a bidet/washlet/spray is present.
 *
 * Allowed sources:
 * - Manufacturer/installation references (e.g. TOTO WASHLET / Geberit AquaClean / GROHE)
 * - OpenStreetMap objects explicitly tagged with toilets:wash or toilets:bidet
 * - User reviews or articles that explicitly mention bidet / washlet / doccetta
 * - Curated rows in data/italy-verified-bidets.json (each must cite evidence)
 */
const fs = require('fs');
const path = require('path');
const { readSeed, writeSeed } = require('./lib/bidet-seed.cjs');
const { mergeIntoSeed } = require('./lib/seed-merge.cjs');

const verifiedPath = path.join(__dirname, '../data/italy-verified-bidets.json');

function toSeedRow(row) {
  const isWarm =
    row.bidetStatus === 'warmed' ||
    /washlet|toto|aquaclean|sensia|sensowash|heated|electronic bidet/i.test(row.bidetType || '');

  return {
    name: row.name,
    address: row.address,
    latitude: String(row.latitude),
    longitude: String(row.longitude),
    city: row.city,
    country: 'Italy',
    type: row.type || 'hotel',
    bidetStatus: row.bidetStatus || (isWarm ? 'warmed' : 'internet'),
    bidetType: row.bidetType,
    sourceUrl: row.sourceUrl,
    sourceQuote: row.sourceQuote,
    verifiedMethod: row.verifiedMethod || 'web-source',
    access: row.access || 'public',
    ...(row.accessNote ? { accessNote: row.accessNote } : {}),
    ...(row.searchAliases ? { searchAliases: row.searchAliases } : {}),
  };
}

if (!fs.existsSync(verifiedPath)) {
  console.error('Missing', verifiedPath);
  process.exit(1);
}

const existing = readSeed();
const verified = JSON.parse(fs.readFileSync(verifiedPath, 'utf8'));
const batch = [];
for (const item of verified) {
  if (!item.sourceUrl || !item.sourceQuote) {
    console.warn('Skipping (no source evidence):', item.name);
    continue;
  }
  batch.push(toSeedRow(item));
}
const { merged, added, skipped } = mergeIntoSeed(existing, batch);
writeSeed(merged);

console.log(`Italy verified: +${added} new (${skipped} skipped, ${verified.length} in source).`);
console.log(`Total seed entries: ${merged.length}`);
