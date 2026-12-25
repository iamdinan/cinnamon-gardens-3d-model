// Bakes hip/ridge roofs (straight skeletons) for src/data/map.json -> src/data/roofs.json
import { readFileSync, writeFileSync } from 'node:fs';
// the CGAL wasm wrapper expects browser globals
globalThis.self = globalThis; globalThis.window = globalThis;
const { SkeletonBuilder } = (await import('straight-skeleton')).default;
const map = JSON.parse(readFileSync(new URL('../src/data/map.json', import.meta.url)));
await SkeletonBuilder.init();
const area = r => r.reduce((a, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return a + x * v - u * y; }, 0) / 2;
const out = {}; let bad = 0;
for (const b of map.buildings) {
  if (b.roof !== 'hip') continue;
  const rings = (b.eave ?? b.rings).map((r, i) => { const q = (area(r) > 0) === (i === 0) ? r : [...r].reverse(); return [...q, q[0]]; });
  const s = SkeletonBuilder.buildFromPolygon(rings);
  if (!s) { bad++; console.warn('no skeleton for', b.id); continue; }
  const tMax = Math.max(...s.vertices.map(v => v[2])), slope = Math.min(b.pitch ?? 0.42, 4.2 / tMax);
  out[b.id] = { v: s.vertices.map(([x, y, t]) => [+x.toFixed(2), +y.toFixed(2), +(t * slope).toFixed(2)]), f: s.polygons };
}
writeFileSync(new URL('../src/data/roofs.json', import.meta.url), JSON.stringify(out));
console.log('roofs baked:', Object.keys(out).length, 'failed:', bad);
