import * as THREE from 'three';
import { canvasTexture, rng, shapeGeometry } from './util.js';

const LAYER = { base: 0, park: 1, lawn: 2, asphalt: 3, walk: 4, field: 5, clay: 5, court: 5, courtgreen: 5, courtblue: 5, nets: 5, service: 6, road: 7, pool: 7, mark: 8, paint: 9, text: 10 };
const Y = k => LAYER[k] * 0.022;
const COLOR = { park: '#a9bd84', lawn: '#97ae72', asphalt: '#a3a5a2', walk: '#d3cdbf', field: '#86a95a', clay: '#cf9d5c', court: '#9b9d97', courtgreen: '#3f7f66', courtblue: '#3c5878', nets: '#7d9a62', service: '#aeb0ad', road: '#8b959c', pool: '#4fb7cf' };
const FIELD = { 'SSC Cricket Ground': '#7fa653', 'MCA Grounds': '#8aa95a', 'D. S. Senanayake College Ground': '#a9a66a', 'NCC Grounds': '#96a45e', 'Sports Ministry Ground': '#a59a63' };

const blotch = (amp, seed) => canvasTexture(256, 256, (g, w, h) => {
  const r = rng(seed); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) {
    const x = r() * w, y = r() * h, s = 4 + r() * 26, a = r() * amp;
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const k = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s); k.addColorStop(0, `rgba(70,60,30,${a})`); k.addColorStop(1, 'rgba(70,60,30,0)'); g.fillStyle = k; g.fillRect(x + dx - s, y + dy - s, s * 2, s * 2); }
  }
});
const mown = () => canvasTexture(64, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(20,50,0,.13)'; g.fillRect(0, 0, w / 2, h); });

function ribbon(pts, w, closed) {                    // thin painted line on the ground
  const out = [], n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b] = pts[i], [c, d] = pts[(i + 1) % n], l = Math.hypot(c - a, d - b) || 1, x = -(d - b) / l * w / 2, y = (c - a) / l * w / 2;
    out.push(a - x, 0, -(b - y), c - x, 0, -(d - y), c + x, 0, -(d + y), a - x, 0, -(b - y), c + x, 0, -(d + y), a + x, 0, -(b + y));
  }
  return out;
}
function lineMesh(verts, color, layer, opacity = 1) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, transparent: opacity < 1, opacity }));
  m.position.y = Y(layer); m.receiveShadow = true; return m;
}

export function createGround(map) {
  const g = new THREE.Group(), [x0, y0, x1, y1] = map.meta.extent, W = x1 - x0, D = y1 - y0;
  const soil = new THREE.MeshLambertMaterial({ color: '#b29a78' }), tex = blotch(0.1, 3); tex.repeat.set(1 / 46, 1 / 46);
  const top = new THREE.Mesh(shapeGeometry([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]), new THREE.MeshLambertMaterial({ color: '#d9d1bd', map: tex })); top.receiveShadow = true;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 9, D), soil); slab.position.set((x0 + x1) / 2, -4.53, -(y0 + y1) / 2);
  g.add(top, slab);

  const stripes = mown(); stripes.repeat.set(1 / 11, 1 / 11);
  for (const a of map.areas) {
    const lay = LAYER[a.kind], m = new THREE.MeshLambertMaterial({ color: a.kind === 'field' ? FIELD[a.name] : COLOR[a.kind] });
    if (a.kind === 'field') m.map = stripes; else if (a.kind === 'park' || a.kind === 'lawn' || a.kind === 'asphalt') m.map = tex;
    const q = new THREE.Mesh(shapeGeometry(a.rings, Y(a.kind)), m); q.receiveShadow = true; g.add(q);
  }

  // road paint
  const dash = []; for (const [a, b, c, d] of map.dash) dash.push(...ribbon([[a, b], [c, d]], 0.22)); g.add(lineMesh(dash, '#f4f1e6', 'paint'));
  const zeb = []; for (const [x, y, t, w] of map.zebra) for (let k = -w / 2 + 0.5; k < w / 2 - 0.2; k += 1) { const nx = -Math.sin(t) * k, ny = Math.cos(t) * k, dx = Math.cos(t) * 1.6, dy = Math.sin(t) * 1.6; zeb.push(...ribbon([[x + nx - dx, y + ny - dy], [x + nx + dx, y + ny + dy]], 0.5)); }
  g.add(lineMesh(zeb, '#fbf9f1', 'paint'));

  // cricket: square, pitch, 30-yard circle, boundary rope
  const rect = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
  for (const [name, cx, cy, sq, pitch] of [['SSC Cricket Ground', -260.5, -99.5, [-258, -99.5, 43, 34], '#d8c69a'], ['MCA Grounds', -161, 120, [-157.5, 118.5, 23, 27], '#cf9f72'], ['D. S. Senanayake College Ground', -298, 120, [-292.5, 123, 29, 32], '#cdb58a']]) {
    g.add(lineMesh(ribbon([[sq[0] - sq[2] / 2, sq[1]], [sq[0] + sq[2] / 2, sq[1]]], sq[3]), '#b7b277', 'mark', 0.65));
    const p = lineMesh(ribbon([[cx, cy - 11], [cx, cy + 11]], 3.05), pitch, 'paint'); g.add(p);
    const crease = []; for (const s of [-1, 1]) for (const o of [10.06, 8.84]) crease.push(...ribbon([[cx - 1.4, cy + s * o], [cx + 1.4, cy + s * o]], 0.14)); g.add(lineMesh(crease, '#ffffff', 'text'));
    const ring = []; for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2; ring.push([cx + Math.cos(t) * 27.4, cy + Math.sin(t) * 27.4 + (Math.sin(t) >= 0 ? 10 : -10)]); }
    const dots = []; for (let i = 0; i < 64; i += 2) dots.push(...ribbon([ring[i], ring[i + 1]], 0.35)); g.add(lineMesh(dots, '#f3f5e4', 'paint'));
    const f = map.areas.find(a => a.name === name).rings[0], c = f.reduce((a, q) => [a[0] + q[0] / f.length, a[1] + q[1] / f.length], [0, 0]);
    g.add(lineMesh(ribbon(f.map(([x, y]) => { const l = Math.hypot(x - c[0], y - c[1]), k = (l - 4) / l; return [c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k]; }), 0.55, true), '#fbfbf4', 'paint'));
  }
  // tennis court east of the NIBM lane
  const tc = [-80, -163.5], tl = []; for (const [w, h] of [[10.97, 23.77], [8.23, 23.77], [8.23, 12.8]]) tl.push(...ribbon(rect(tc[0], tc[1], w, h), 0.16, true)); tl.push(...ribbon([[tc[0] - 5.9, tc[1]], [tc[0] + 5.9, tc[1]]], 0.2)); g.add(lineMesh(tl, '#fff', 'paint'));
  return g;
}

/** Street names painted along the carriageway. */
export function roadNames(list) {
  const g = new THREE.Group();
  for (const [text, x, y, deg, size] of list) {
    const c = document.createElement('canvas'), k = c.getContext('2d'), font = '600 96px Overpass, sans-serif'; k.font = font;
    c.width = Math.ceil(k.measureText(text).width) + 40; c.height = 128; k.font = font; k.textBaseline = 'middle'; k.fillStyle = '#fffdf4'; k.fillText(text, 20, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
    const lay = LAYER.text, m = new THREE.Mesh(new THREE.PlaneGeometry(size * c.width / c.height, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.position.set(x, Y('text'), -y); m.rotation.y = deg * Math.PI / 180; g.add(m);
  }
  return g;
}

/** The user's own map screenshot, laid on the ground at its registered position. */
export function screenshotPlane(map, url) {
  const { s, tx, ty, w, h } = map.meta.shot, t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w / s, h / s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  // drawn over the ground but under the see-through buildings, whatever the camera angle
  m.material.depthTest = false; m.position.set((w / 2 - tx) / s, 0.05, -(ty - h / 2) / s); m.visible = false; m.renderOrder = 5; return m;
}
/** Every building footprint as a thin line, for checking against the screenshot. */
export function footprints(map) {
  const v = []; for (const b of map.buildings) for (const r of b.rings) v.push(...ribbon(r, 0.45, true));
  const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), new THREE.MeshBasicMaterial({ color: '#c2410c', side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  m.position.y = 0.05; m.renderOrder = 6; m.visible = false; return m;
}
export function cropOutline(map) {
  const v = ribbon(map.meta.crop, 0.9, true), m = lineMesh(v, '#a04e22', 'text', 0.9); m.position.y = 0.3; return m;
}
