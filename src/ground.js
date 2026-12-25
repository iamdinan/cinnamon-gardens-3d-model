import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blotch, canvasTexture, oval, resample, shapeGeometry, soften } from './util.js';

const LAYER = { base: 0, park: 1, lawn: 2, asphalt: 3, walk: 4, field: 5, clay: 5, court: 5, courtgreen: 5, courtblue: 5, nets: 5, service: 6, road: 7, pool: 7, mark: 8, paint: 9, text: 10 };
const Y = k => LAYER[k] * 0.022;
/** Upper layers first, and all of them after buildings and trees: covered ground is then never shaded. */
const order = k => 20 - LAYER[k];
const COLOR = { park: '#a9bd84', lawn: '#97ae72', asphalt: '#a4a39e', walk: '#d3cdbf', field: '#86a95a', clay: '#cf9d5c', court: '#9b9d97', courtgreen: '#3f7f66', courtblue: '#3c5878', nets: '#7d9a62', service: '#adaca7', road: '#8b8e90', pool: '#4fb7cf' };
const FIELD = { 'SSC Cricket Ground': '#7fa653', 'MCA Grounds': '#8aa95a', 'D. S. Senanayake College Ground': '#a9a66a', 'NCC Grounds': '#96a45e', 'Sports Ministry Ground': '#a59a63' };

// name, pitch centre, square (centre, size), pitch colour
const CRICKET = [['SSC Cricket Ground', -260.5, -99.5, [-258, -99.5, 43, 34], '#d8c69a'], ['MCA Grounds', -161, 120, [-157.5, 118.5, 23, 27], '#cf9f72'], ['D. S. Senanayake College Ground', -298, 120, [-292.5, 123, 29, 32], '#cdb58a']];

const mown = () => canvasTexture(64, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(20,50,0,.13)'; g.fillRect(0, 0, w / 2, h); });

/** Thin painted line on the ground, corners mitred. */
function ribbon(pts, w, closed) {
  const out = [], n = pts.length, dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const side = pts.map((p, i) => {
    const next = closed || i < n - 1 ? dir(p, pts[(i + 1) % n]) : null, prev = closed || i ? dir(pts[(i + n - 1) % n], p) : next, [ax, ay] = prev, [bx, by] = next ?? prev;
    const k = w / 2 / Math.max(0.5, 1 + ax * bx + ay * by);      // widens with the turn; the floor keeps hairpins short
    return [-(ay + by) * k, (ax + bx) * k];
  });
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n, [a, b] = pts[i], [c, d] = pts[j], [x, y] = side[i], [u, v] = side[j];
    out.push(a - x, 0, -(b - y), c - u, 0, -(d - v), c + u, 0, -(d + v), a - x, 0, -(b - y), c + u, 0, -(d + v), a + x, 0, -(b + y));
  }
  return out;
}
function lineMesh(verts, color, layer, opacity = 1) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, transparent: opacity < 1, opacity }));
  m.position.y = Y(layer); m.receiveShadow = true; if (opacity === 1) m.renderOrder = order(layer); return m;
}

export function createGround(map) {
  const g = new THREE.Group(), [x0, y0, x1, y1] = map.meta.extent, W = x1 - x0, D = y1 - y0;
  const soil = new THREE.MeshLambertMaterial({ color: '#b29a78' }), tex = blotch(0.1, 3); tex.repeat.set(1 / 46, 1 / 46);
  const top = new THREE.Mesh(shapeGeometry([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]), new THREE.MeshLambertMaterial({ color: '#d9d1bd', map: tex })); top.receiveShadow = true; top.renderOrder = order('base');
  const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 9, D), soil); slab.position.set((x0 + x1) / 2, -4.53, -(y0 + y1) / 2);
  g.add(top, slab);

  const stripes = mown(); stripes.repeat.set(1 / 11, 1 / 11);
  const surfaces = new Map(), boundary = {};         // one mesh per surface rather than one per patch
  for (const { kind, name, rings } of map.areas) {
    const key = kind === 'field' ? name : kind; let shape = rings;
    if (kind === 'lawn') shape = rings.map(r => soften(soften(r))); else if (CRICKET.some(c => c[0] === name)) shape = [boundary[name] = oval(rings[0])];
    if (!surfaces.has(key)) surfaces.set(key, { kind, parts: [] }); surfaces.get(key).parts.push(shapeGeometry(shape, Y(kind)));
  }
  for (const [key, { kind, parts }] of surfaces) {
    const m = new THREE.MeshLambertMaterial({ color: FIELD[key] ?? COLOR[kind] });
    if (kind === 'field') m.map = stripes; else if (kind === 'park' || kind === 'lawn' || kind === 'asphalt') m.map = tex;
    const q = new THREE.Mesh(mergeGeometries(parts), m); q.receiveShadow = true; q.renderOrder = order(kind); g.add(q);
  }

  // road paint
  const dash = []; for (const [a, b, c, d] of map.dash) dash.push(...ribbon([[a, b], [c, d]], 0.22)); g.add(lineMesh(dash, '#f4f1e6', 'paint'));
  const zeb = []; for (const [x, y, t, w] of map.zebra) for (let k = -w / 2 + 0.5; k < w / 2 - 0.2; k += 1) { const nx = -Math.sin(t) * k, ny = Math.cos(t) * k, dx = Math.cos(t) * 1.6, dy = Math.sin(t) * 1.6; zeb.push(...ribbon([[x + nx - dx, y + ny - dy], [x + nx + dx, y + ny + dy]], 0.5)); }
  g.add(lineMesh(zeb, '#fbf9f1', 'paint'));

  // cricket: square, pitch, 30-yard circle, boundary rope
  const rect = (cx, cy, w, h) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
  for (const [name, cx, cy, sq, pitch] of CRICKET) {
    g.add(lineMesh(ribbon([[sq[0] - sq[2] / 2, sq[1]], [sq[0] + sq[2] / 2, sq[1]]], sq[3]), '#b7b277', 'mark', 0.65));
    const p = lineMesh(ribbon([[cx, cy - 11], [cx, cy + 11]], 3.05), pitch, 'paint'); g.add(p);
    const crease = []; for (const s of [-1, 1]) for (const o of [10.06, 8.84]) crease.push(...ribbon([[cx - 1.4, cy + s * o], [cx + 1.4, cy + s * o]], 0.14)); g.add(lineMesh(crease, '#ffffff', 'text'));
    const arc = []; for (let i = 0; i <= 32; i++) { const t = (i / 32) * Math.PI; arc.push([Math.cos(t) * 27.4, Math.sin(t) * 27.4 + 10]); }
    const ring = resample([...arc, ...arc.map(([x, y]) => [-x, -y])].map(([x, y]) => [cx + x, cy + y]), 160);   // two half circles joined by straights
    const dots = []; for (let i = 0; i < 160; i += 4) dots.push(...ribbon(ring.slice(i, i + 3), 0.35)); g.add(lineMesh(dots, '#f3f5e4', 'paint'));
    const f = boundary[name], c = f.reduce((a, q) => [a[0] + q[0] / f.length, a[1] + q[1] / f.length], [0, 0]);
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
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size * c.width / c.height, size).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.position.set(x, Y('text'), -y); m.rotation.y = m.userData.along = deg * Math.PI / 180; g.add(m);
  }
  return g;
}
/** Turns names that would read upside down from where the camera is; near side-on they stay as they are. */
export function faceRoadNames(group, azimuth) {
  for (const { rotation, userData: { along } } of group.children) { const c = Math.cos(along - azimuth); if (Math.abs(c) > 0.12) rotation.y = c > 0 ? along : along + Math.PI; }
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
/** Edge of the traced screenshot: solid in the open, fainter where trees or buildings stand in front. */
export function cropOutline(map) {
  const g = new THREE.Group(), line = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ribbon(map.meta.crop, 1.3, true), 3));
  for (const [opacity, depthTest] of [[0.55, false], [1, true]]) { const m = new THREE.Mesh(line, new THREE.MeshBasicMaterial({ color: '#c2410c', side: THREE.DoubleSide, transparent: true, opacity, depthTest, depthWrite: false, toneMapped: false })); m.renderOrder = 8; g.add(m); }
  g.position.y = 0.3; return g;
}
