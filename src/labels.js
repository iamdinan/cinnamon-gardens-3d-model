import * as THREE from 'three';
import { inside } from './util.js';

/** Screen-space place names: highest priority wins where two would overlap, and none shows through a building. */
export function createLabels(root, map, px, wake) {
  const mid = n => { const b = map.buildings.filter(b => b.name === n); const m = b.reduce((a, c) => (c.rings[0].length && size(c) > size(a) ? c : a), b[0]); const r = m.rings[0]; return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length, m.h + 5]; };
  const size = b => { const xs = b.rings[0].map(p => p[0]), ys = b.rings[0].map(p => p[1]); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
  // the building a name belongs to never hides it
  const owner = p => map.buildings.reduce((best, b) => { const d = inside(p, b.rings[0]) ? 0 : Math.min(...b.rings[0].map(q => Math.hypot(q[0] - p[0], q[1] - p[1]))); return d < best[0] ? [d, b.name ?? b.id] : best; }, [40, null])[1];
  const walls = map.buildings.flatMap(b => b.rings[0].map(([x, y], i, r) => { const [u, v] = r[(i + 1) % r.length]; return { x, y, u: u - x, v: v - y, h: b.h, who: b.name ?? b.id }; })).sort((a, b) => b.h - a.h);
  /** Does a wall stand between the eye and an anchor? Crosses the sight line with each wall in plan, then compares heights there. */
  const blocked = (a, own, eye) => {
    const dx = a.x - eye.x, dy = eye.z - a.z, low = Math.min(a.y, eye.y);
    for (const w of walls) {
      if (w.h <= low) return false; const k = dx * w.v - dy * w.u; if (!k || w.who === own) continue;
      const x = w.x - eye.x, y = w.y + eye.z, t = (x * w.v - y * w.u) / k, s = (x * dy - y * dx) / k;
      if (t > 0 && t < 1 && s >= 0 && s <= 1 && eye.y + t * (a.y - eye.y) < w.h) return true;
    }
    return false;
  };
  const list = [
    ['National Institute of\nBusiness Management', mid('National Institute of Business Management (NIBM)'), 'key'], ['SSC Cricket Ground', [-260, -95, 3], 'green'], ['Hector Kobbekaduwa Agrarian\nResearch & Training Institute', mid('Hector Kobbekaduwa Agrarian Research & Training Institute (HARTI)'), ''],
    ['MCA Grounds', [-160, 120, 3], 'green'], ['Lions Activity Center,\nColombo 7', [...px(470, 418), 11], 'violet'], ['Wimalasurendra\nAuditorium', mid('Wimalasurendra Auditorium (IESL)'), ''], ['Institution of\nEngineers (IESL)', [...px(600, 355), 18], ''], ['Institute of\nArchitects (SLIA)', mid('Sri Lanka Institute of Architects (SLIA)'), ''],
    ['gapHQ', mid('gapHQ'), ''], ['British High Commission', [105, -92, 12], ''], ['Tower Hall Theatre\nFoundation', mid('Tower Hall Theatre Foundation'), 'violet'], ['Mercantile Cricket\nAssociation', [-185, 40, 13], 'green'], ['Disaster Management\nCentre', mid('Disaster Management Centre'), ''],
    ['SLAAS', mid('Sri Lanka Association for the Advancement of Science (SLAAS)'), ''], ['SSC Pavilion', mid('Sinhalese Sports Club (SSC) – pavilion'), 'green'], ['D. S. Senanayake\nCollege Ground', [-290, 118, 3], 'green'], ['Colombo International\nSchool', mid('Colombo International School'), ''], ['National Science Foundation', mid('National Science Foundation'), ''], ['Department of Meteorology', mid('Department of Meteorology'), ''], ['Water Resources Board', mid('Water Resources Board'), ''],
  ].map(([text, [x, y, h], kind]) => { const el = document.createElement('div'); el.className = 'label ' + kind; el.innerHTML = '<span></span><i></i>'; el.firstChild.textContent = text; root.append(el); return { el, pos: new THREE.Vector3(x, h, -y), own: owner([x, y]), w: 0, h: 0 }; });
  const v = new THREE.Vector3(); let on = true;
  document.fonts.ready.then(() => list.forEach(l => { l.w = 0; }));
  // boxes the names keep clear of, measured again only when one of them changes
  const ui = [...document.querySelectorAll('.title, .panel, #menu, .card, footer p, #compass')]; let boxes = null;
  const stale = () => { boxes = null; wake(); }, watch = new ResizeObserver(stale); ui.forEach(e => watch.observe(e)); addEventListener('resize', stale);
  return {
    toggle(s) { on = s; root.hidden = !s; },
    update(camera) {
      if (!on) return; const W = innerWidth, H = innerHeight;
      boxes ??= ui.map(e => e.getBoundingClientRect()).filter(r => r.width).map(r => [r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]); const used = [...boxes];
      for (const l of list) {
        if (!l.w) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
        v.copy(l.pos).project(camera); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H, b = [x - l.w / 2 - 4, y - l.h - 2, x + l.w / 2 + 4, y];
        const ok = v.z < 1 && b[0] > 0 && b[2] < W && b[1] > 0 && b[3] < H && !used.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]) && !blocked(l.pos, l.own, camera.position);
        l.el.classList.toggle('on', ok); if (ok) used.push(b); l.el.style.transform = `translate(${(x - l.w / 2).toFixed(1)}px, ${(y - l.h).toFixed(1)}px)`;
      }
    },
  };
}
