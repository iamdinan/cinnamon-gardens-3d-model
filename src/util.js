import * as THREE from 'three';

export const area2 = r => r.reduce((a, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return a + x * v - u * y; }, 0) / 2;
/** Outer ring counter-clockwise, holes clockwise: "outside" is then always right of travel. */
export const wind = rings => rings.map((r, i) => ((area2(r) > 0) === (i === 0) ? r : [...r].reverse()));
export const v2 = ([x, y]) => new THREE.Vector2(x, y);

/** Flat polygon at height y, UVs in metres. Map (x, y) becomes world (x, height, -y). */
export function shapeGeometry(rings, y = 0) {
  const s = new THREE.Shape(rings[0].map(v2));
  s.holes = rings.slice(1).map(r => new THREE.Path(r.map(v2)));
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, y, 0);
}

export function triangulate(rings) {
  const pts = rings.flat();
  return { pts, tris: THREE.ShapeUtils.triangulateShape(rings[0].map(v2), rings.slice(1).map(r => r.map(v2))) };
}

export function inside([x, y], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [p, q] = ring[j];
    if ((b > y) !== (q > y) && x < ((p - a) * (y - b)) / (q - b) + a) c = !c;
  }
  return c;
}

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296);
}

export function longestEdge(ring) {
  let best = 0, ang = 0;
  ring.forEach(([x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length], l = Math.hypot(u - x, v - y);
    if (l > best) { best = l; ang = Math.atan2(v - y, u - x); }
  });
  return ang;
}

const mix = ([x, y], [u, v], t) => [x + (u - x) * t, y + (v - y) * t];

/** n evenly spaced points along a closed outline. */
export function resample(ring, n) {
  const at = [0], out = [];
  ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; at.push(at[i] + Math.hypot(u - x, v - y)); });
  for (let k = 0, i = 0; k < n; k++) {
    const d = at.at(-1) * k / n; while (at[i + 1] <= d) i++;
    out.push(mix(ring[i], ring[(i + 1) % ring.length], (d - at[i]) / (at[i + 1] - at[i])));
  }
  return out;
}

/** A coarsely traced oval as a smooth one: even points, each relaxed toward its neighbours. */
export function oval(ring) {
  const n = 144; let r = resample(ring, n);
  for (let k = 0; k < 14; k++) r = r.map((p, i) => mix(p, mix(r[(i + n - 1) % n], r[(i + 1) % n], 0.5), 0.5));
  return r;
}

/** Rounds the corners of an outline, taking at most `cut` metres off either side of each. */
export const soften = (ring, cut = 2.5) => ring.flatMap((p, i) => {
  const q = ring[(i + 1) % ring.length], t = Math.min(0.25, cut / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1));
  return [mix(p, q, t), mix(q, p, t)];
});

export function canvasTexture(w, h, draw, { repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Soft irregular staining, tileable. */
export const blotch = (amp, seed) => canvasTexture(256, 256, (g, w, h) => {
  const r = rng(seed); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) {
    const x = r() * w, y = r() * h, s = 4 + r() * 26, a = r() * amp;
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const k = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s); k.addColorStop(0, `rgba(70,60,30,${a})`); k.addColorStop(1, 'rgba(70,60,30,0)'); g.fillStyle = k; g.fillRect(x + dx - s, y + dy - s, s * 2, s * 2); }
  }
});
