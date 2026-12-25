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

export function canvasTexture(w, h, draw, { repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
