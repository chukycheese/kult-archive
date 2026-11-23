#!/usr/bin/env node
/**
 * locations.geojson → locations.csv
 * 실행: npm run locations:csv
 * GeoJSON을 원본으로 두고, 스프레드시트용 CSV를 같은 값으로 다시 만든다.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "public/data/locations.geojson");
const OUT = join(ROOT, "public/data/locations.csv");

const COLS = ["id", "name", "orgId", "kind", "status", "region", "address", "precision",
  "lat", "lon", "basis", "source_outlet", "source_title", "source_url", "note", "updated"];

const cell = (v) => {
  const s = String(v == null ? "" : v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const fc = JSON.parse(await readFile(SRC, "utf8"));
const rows = [COLS.join(",")];
for (const f of fc.features || []) {
  const p = f.properties || {};
  const s0 = (p.sources || [])[0] || {};
  const c = (f.geometry && f.geometry.coordinates) || [];
  rows.push([p.id, p.name, p.orgId, p.kind, p.status, p.region, p.address, p.precision,
    c[1], c[0], p.basis, s0.outlet, s0.title, s0.url, p.note, p.updated].map(cell).join(","));
}
await writeFile(OUT, rows.join("\n") + "\n", "utf8");
console.log(`  locations.csv ← ${rows.length - 1} rows`);
