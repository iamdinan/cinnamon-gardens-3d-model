import * as THREE from 'three';
import { blotch, canvasTexture, inside, longestEdge, rng, triangulate, v2, wind } from './util.js';

const FLOOR = 3.3, BAY = 3.4, PARAPET = 0.5;
const WALLS = ['#efe9dd', '#e9e4d8', '#f3efe6', '#e6dfd0', '#ece6dc'];
const SSC = [-260, -95];
const NETS = '#77867d';                              // covered practice nets: a building outline, but no rooms

/** Storeys as drawn and as quoted on the card; open stands and the nets have none. */
export const storeys = b => (b.roof === 'canopy' || b.color === NETS ? 0 : Math.max(1, Math.round(b.h / FLOOR)));

/** Growing triangle soup with colour and building id per vertex. */
class Soup {
  p = []; uv = []; c = []; id = [];
  tri(a, b, c, color, id, ua = [0, 0], ub = [0, 0], uc = [0, 0], shade = [1, 1, 1]) {
    this.p.push(...a, ...b, ...c); this.uv.push(...ua, ...ub, ...uc);
    for (const k of shade) { this.c.push(color.r * k, color.g * k, color.b * k); this.id.push(id); }
  }
  /** a, b along the bottom, c, d back along the top; `foot` dims the bottom edge. */
  quad(a, b, c, d, color, id, u0 = 0, v0 = 0, u1 = 0, v1 = 0, foot = 1) {
    this.tri(a, b, c, color, id, [u0, v0], [u1, v0], [u1, v1], [foot, foot, 1]); this.tri(a, c, d, color, id, [u0, v0], [u1, v1], [u0, v1], [foot, 1, 1]);
  }
  mesh(material, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('bid', new THREE.Float32BufferAttribute(this.id, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.name = name; m.castShadow = m.receiveShadow = true; return m;
  }
}
const P = ([x, y], h) => [x, h, -y];

/** Upright walls. With `floors`, that many rows of windows, each wall starting at a different one. */
function walls(s, rings, y0, y1, color, id, floors = 0) {
  for (const r of rings) r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], bays = floors && Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / BAY), u = (id * 3 + i) % 4, v = (id + i * 2) % 4, foot = floors ? 0.8 : 1;
    if (bays) s.quad(P(a, y0), P(b, y0), P(b, y1), P(a, y1), color, id, u, v, u + bays, v + floors, foot);
    else s.quad(P(a, y0), P(b, y0), P(b, y1), P(a, y1), color, id, 0.08, 0.5, 0.08, 0.5, foot);     // plain wall between two windows
  });
}
function cap(s, rings, h, color, id, uv = p => p) {
  const { pts, tris } = triangulate(rings), y = typeof h === 'function' ? h : () => h;
  for (const [a, b, c] of tris) {
    const [A, B, C] = [pts[a], pts[b], pts[c]], up = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
    const [q, r] = up ? [B, C] : [C, B];
    s.tri(P(A, y(A)), P(q, y(q)), P(r, y(r)), color, id, uv(A), uv(q), uv(r));
  }
}
function box(s, [x, y], w, d, h, ang, y0, color, id) {
  const c = Math.cos(ang), n = Math.sin(ang);
  const r = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + (a * c - b * n) / 2, y + (a * n + b * c) / 2]);
  walls(s, [r], y0, y0 + h, color, id); cap(s, [r], y0 + h, color, id);
}
/** How far a hipped roof has risen above its eaves at a point. */
function rise({ v, f }, p) {
  const face = f.map(i => i.map(k => v[k])).find(q => inside(p, q)); if (!face) return 0;
  const n = [0, 0, 0]; face.forEach((a, i) => { const b = face[(i + 1) % face.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); });
  return face[0][2] - (n[0] * (p[0] - face[0][0]) + n[1] * (p[1] - face[0][1])) / n[2];
}

const facade = () => canvasTexture(512, 512, (g, w) => {        // 4 x 4 bays, so that neighbouring windows differ
  const r = rng(4), box = (c, x, y, a, b) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
  box('#fff', 0, 0, w, w);
  for (let y = 0; y < w; y += 128) for (let x = 0; x < w; x += 128) {
    box('#d5d2ca', x, y + 123, 128, 5); box('#f7f5ef', x + 20, y + 26, 88, 66);       // floor line, frame
    const glass = g.createLinearGradient(0, y + 30, 0, y + 88), dim = r() * 0.3; glass.addColorStop(0, '#82979f'); glass.addColorStop(0.45, '#5b6e77'); glass.addColorStop(1, '#47575f');
    box(glass, x + 24, y + 30, 80, 58); box(`rgba(22,30,34,${dim})`, x + 24, y + 30, 80, 58);
    for (const pane of [24, 66]) if (r() < 0.4) box(['#c9c1b0', '#b3b0a4', '#d6cfc0'][Math.floor(r() * 3)], x + pane, y + 30, 38, 10 + r() * 34);   // blind
    box('rgba(24,30,32,.4)', x + 24, y + 30, 80, 4); box('#eeeae1', x + 62, y + 30, 4, 58); box('#c3beb3', x + 18, y + 92, 92, 5);   // reveal, mullion, sill
  }
});
const tiles = () => canvasTexture(512, 512, (g, w) => {         // 4.8 m: 8 courses of 16 tiles, each course half a tile along
  const r = rng(12); g.fillStyle = '#fff'; g.fillRect(0, 0, w, w);
  for (let c = 0; c < 8; c++) {
    const tone = Array.from({ length: 16 }, r), y = c * 64;
    for (let i = -1; i < 16; i++) {
      const x = i * 32 + (c % 2) * 16, k = tone[(i + 16) % 16] - 0.5, roll = g.createLinearGradient(x, 0, x + 32, 0);
      g.fillStyle = k > 0 ? `rgba(255,228,200,${k * 0.3})` : `rgba(70,30,14,${-k * 0.3})`; g.fillRect(x, y, 32, 64);
      roll.addColorStop(0, 'rgba(60,25,10,.2)'); roll.addColorStop(0.3, 'rgba(60,25,10,0)'); roll.addColorStop(0.7, 'rgba(60,25,10,0)'); roll.addColorStop(1, 'rgba(60,25,10,.2)'); g.fillStyle = roll; g.fillRect(x, y, 32, 64);
    }
    g.fillStyle = 'rgba(60,25,10,.28)'; g.fillRect(0, y + 57, w, 7);
  }
});
const rows = () => canvasTexture(8, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#a9b0b3'; g.fillRect(0, h - 20, w, 20); });
const panels = () => canvasTexture(256, 192, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
    const x = i * 42 + 3, y = r * 82 + 4;
    g.fillStyle = '#c4ccd2'; g.fillRect(x, y, 40, 80); g.fillStyle = '#22364f'; g.fillRect(x + 1.5, y + 1.5, 37, 77);
    g.strokeStyle = 'rgba(150,180,210,.35)'; g.lineWidth = 1; g.beginPath();
    for (let k = 1; k < 4; k++) { g.moveTo(x + k * 9.5, y + 2); g.lineTo(x + k * 9.5, y + 78); } for (let k = 1; k < 7; k++) { g.moveTo(x + 2, y + k * 11); g.lineTo(x + 38, y + k * 11); }
    g.stroke();
  }
});

export function createBuildings(map, roofs) {
  const S = { wall: new Soup(), flat: new Soup(), hip: new Soup(), solar: new Soup(), seat: new Soup() };
  const tint = new THREE.Color();
  for (const b of map.buildings) {
    const rings = wind(b.rings), id = b.id, h = b.h, rnd = rng(id + 11), roof = new THREE.Color(b.color);
    const wall = new THREE.Color(WALLS[id % WALLS.length]), ang = longestEdge(rings[0]);

    if (b.roof === 'canopy') {                     // open stand: raked seating, posts, thin roof
      const c = rings[0].reduce((a, p) => [a[0] + p[0] / rings[0].length, a[1] + p[1] / rings[0].length], [0, 0]);
      const l = Math.hypot(SSC[0] - c[0], SSC[1] - c[1]), d = [(SSC[0] - c[0]) / l, (SSC[1] - c[1]) / l], t = p => (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1];
      const inner = rings[0].map(([x, y]) => [c[0] + (x - c[0]) * 0.93, c[1] + (y - c[1]) * 0.93]), ts = inner.map(t), lo = Math.min(...ts), hi = Math.max(...ts);
      const rake = p => 1 + (1 - (t(p) - lo) / (hi - lo)) * 5, seat = new THREE.Color('#8fa3ad');
      inner.forEach((a, i) => { const e = inner[(i + 1) % inner.length]; S.wall.quad(P(a, 0), P(e, 0), P(e, rake(e)), P(a, rake(a)), wall, id); });
      cap(S.seat, [inner], rake, seat, id, p => [0, t(p) / 0.9]);
      walls(S.flat, rings, h - 0.5, h, roof, id); cap(S.flat, rings, h, roof, id);
      const under = new Soup(); cap(under, rings, h - 0.5, roof, id);
      for (let i = 0; i < under.p.length; i += 9) { const p = under.p; S.flat.tri(p.slice(i, i + 3), p.slice(i + 6, i + 9), p.slice(i + 3, i + 6), roof, id); }
      inner.forEach((a, i) => { const e = inner[(i + 1) % inner.length], n = Math.max(1, Math.round(Math.hypot(e[0] - a[0], e[1] - a[1]) / 9)); for (let k = 0; k < n; k++) box(S.flat, [a[0] + (e[0] - a[0]) * k / n, a[1] + (e[1] - a[1]) * k / n], 0.35, 0.35, h - 0.5, ang, 0, seat, id); });
      continue;
    }

    const floors = h < 3.6 ? 0 : storeys(b);
    if (b.roof === 'dome') {
      const c = rings[0].reduce((a, p) => [a[0] + p[0] / rings[0].length, a[1] + p[1] / rings[0].length], [0, 0]);
      walls(S.wall, rings, 0, h - 2, wall, id, floors);
      const N = 6, at = k => { const r = Math.cos((k / N) * Math.PI / 2); return [rings[0].map(([x, y]) => [c[0] + (x - c[0]) * r, c[1] + (y - c[1]) * r]), h - 2 + 2 * Math.sin((k / N) * Math.PI / 2)]; };
      for (let k = 0; k < N; k++) { const [r0, y0] = at(k), [r1, y1] = at(k + 1); r0.forEach((a, i) => { const j = (i + 1) % r0.length; S.flat.tri(P(a, y0), P(r0[j], y0), P(r1[j], y1), roof, id); if (k < N - 1) S.flat.tri(P(a, y0), P(r1[j], y1), P(r1[i], y1), roof, id); }); }
      continue;
    }

    const sk = roofs[id];
    if (b.roof === 'hip' && sk) {
      walls(S.wall, rings, 0, h, wall, id, floors);
      for (const f of sk.f) {
        const pts = f.map(i => sk.v[i]);
        let e = 0; for (let i = 0; i < pts.length; i++) if (pts[i][2] < 0.01 && pts[(i + 1) % pts.length][2] < 0.01) e = i;
        const a = pts[e], z = pts[(e + 1) % pts.length], l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, d = [(z[0] - a[0]) / l, (z[1] - a[1]) / l];
        const uv = p => [((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / 2.4, Math.abs((p[0] - a[0]) * -d[1] + (p[1] - a[1]) * d[0]) / 2.4];
        for (const t of THREE.ShapeUtils.triangulateShape(pts.map(v2), [])) {
          const [A, B, C] = t.map(i => pts[i]), up = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0, [q, r] = up ? [B, C] : [C, B];
          S.hip.tri(P(A, h + A[2]), P(q, h + q[2]), P(r, h + r[2]), roof, id, uv(A), uv(q), uv(r));
        }
      }
      for (const d of b.detail ?? []) {              // coloured strip lying on the slope
        const c = new THREE.Color('#c0693f'), [r] = wind([d]), y = p => h + rise(sk, p) + 0.25;
        cap(S.flat, [r], y, c, id); r.forEach((a, i) => { const e = r[(i + 1) % r.length]; S.flat.quad(P(a, h), P(e, h), P(e, y(e)), P(a, y(a)), c, id); });
      }
      continue;
    }

    const lip = b.inset ? PARAPET : 0;
    walls(S.wall, rings, 0, h, wall, id, floors);
    if (b.inset) {
      const ins = wind(b.inset); walls(S.wall, rings, h, h + lip, wall, id);
      cap(S.flat, [...rings.slice(0, 1), ...ins.slice(0, 1)], h + lip, wall, id);
      rings.slice(1).forEach((r, i) => ins[i + 1] && cap(S.flat, [ins[i + 1], r], h + lip, wall, id));
      ins.forEach(r => [...r].reverse().forEach((a, i, q) => { const e = q[(i + 1) % q.length]; S.flat.quad(P(a, h), P(e, h), P(e, h + lip), P(a, h + lip), wall, id); }));
      cap(S.flat, ins, h, roof, id);
    } else cap(S.flat, rings, h, roof, id);
    const top = b.inset ? wind(b.inset) : rings;
    if (b.solar) { const c = Math.cos(ang), s = Math.sin(ang); cap(S.solar, top, h + 0.3, tint.set('#fff').clone(), id, ([x, y]) => [(x * c + y * s) / 6.4, (-x * s + y * c) / 4.8]); }
    if (b.kit) {
      const xs = top[0].map(p => p[0]), ys = top[0].map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, d = Math.max(...ys) - y0, g = new THREE.Color('#cfcbc2');
      for (let i = 0, put = []; i < 60 && put.length < 6; i++) {
        const p = [x0 + rnd() * w, y0 + rnd() * d], ok = [[2, 2], [2, -2], [-2, 2], [-2, -2]].every(o => inside([p[0] + o[0], p[1] + o[1]], top[0]));
        if (ok && put.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > 4.4)) { box(S.flat, p, 1.6 + rnd() * 2, 1.2 + rnd() * 1.2, 0.9 + rnd() * 0.9, ang, h, g, id); put.push(p); }
      }
    }
  }
  const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o });
  const g = new THREE.Group(), every = (t, x, y = x) => { t.repeat.set(1 / x, 1 / y); return t; }; g.name = 'buildings';
  g.add(S.wall.mesh(std({ map: every(facade(), 4) }), 'walls'), S.flat.mesh(std({ map: every(blotch(0.06, 8), 34) }), 'flat'), S.hip.mesh(std({ map: every(tiles(), 2), side: THREE.DoubleSide }), 'hip'), S.seat.mesh(std({ map: rows() }), 'seat'),
    S.solar.mesh(std({ map: panels(), alphaTest: 0.5, roughness: 0.35, metalness: 0.2 }), 'solar'));
  g.getObjectByName('solar').castShadow = false;
  return g;
}

/** Translucent shell drawn around the selected building. */
export function shell(b, roofs) {
  const s = new Soup(), rings = wind(b.rings), c = new THREE.Color('#ff8a3d'), top = b.h + (roofs[b.id] ? Math.max(...roofs[b.id].v.map(v => v[2])) : 0) + 0.8;
  const grow = rings.map(r => r.map((p, i) => { const a = r[(i + r.length - 1) % r.length], z = r[(i + 1) % r.length], dx = z[0] - a[0], dy = z[1] - a[1], l = Math.hypot(dx, dy) || 1; return [p[0] + dy / l * 0.35, p[1] - dx / l * 0.35]; }));
  walls(s, grow, 0, top, c, b.id); cap(s, grow, top, c, b.id);
  const m = s.mesh(new THREE.MeshBasicMaterial({ color: '#ff8a3d', transparent: true, opacity: 0.32, depthWrite: false }), 'shell'); m.castShadow = m.receiveShadow = false;
  const pts = []; grow.forEach(r => r.forEach((a, i) => { const e = r[(i + 1) % r.length]; pts.push(...P(a, top), ...P(e, top), ...P(a, 0.2), ...P(e, 0.2)); }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  m.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c2500f', transparent: true })));
  m.traverse(o => { o.renderOrder = 8; }); return m;            // above the screenshot and see-through buildings of Compare
}
