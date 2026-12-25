import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '@fontsource/overpass/latin-400.css';
import '@fontsource/overpass/latin-600.css';
import '@fontsource/overpass/latin-800.css';
import './style.css';
import map from './data/map.json';
import roofs from './data/roofs.json';
import shotUrl from './assets/screenshot.png';
import { createBuildings, shell } from './buildings.js';
import { createGround, cropOutline, footprints, roadNames, screenshotPlane } from './ground.js';
import { createTrees } from './trees.js';
import { createLabels } from './labels.js';
import { area2 } from './util.js';

const $ = s => document.querySelector(s), canvas = $('#scene');
const px = (x, y) => [(x - map.meta.shot.tx) / map.meta.shot.s, (map.meta.shot.ty - y) / map.meta.shot.s];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------- renderer
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { window.mapProblem('webgl'); throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#cfdcdc'); scene.fog = new THREE.Fog('#cfdcdc', 700, 2200);

// Mid-afternoon late-December sun over Colombo: south-west, about 45 degrees up.
scene.add(new THREE.HemisphereLight('#dcebf5', '#a5987c', 1.05));
const sun = new THREE.DirectionalLight('#ffedd0', 4.1); sun.position.set(-97 - 330, 470, 330); sun.target.position.set(-97, 0, 10); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -350, right: 350, top: 300, bottom: -300, near: 60, far: 1200 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.35;
scene.add(sun, sun.target);

// --------------------------------------------------------------------- scene
const buildings = createBuildings(map, roofs), trees = createTrees(map), outline = cropOutline(map), shot = screenshotPlane(map, shotUrl), plan = footprints(map);
scene.add(createGround(map), buildings, trees, outline, shot, plan);

const along = (name, x, y, size) => {               // street-name anchor: nearest point on that road, local bearing
  let best = [1e9];
  for (const r of map.roads) if (r.name === name) for (let i = 0; i < r.pts.length - 1; i++) {
    const [a, b] = r.pts[i], [c, d] = r.pts[i + 1], l2 = (c - a) ** 2 + (d - b) ** 2, t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l2)), p = [a + t * (c - a), b + t * (d - b)], e = Math.hypot(p[0] - x, p[1] - y);
    if (e < best[0]) { let g = Math.atan2(d - b, c - a) * 180 / Math.PI; if (g > 90) g -= 180; if (g <= -90) g += 180; best = [e, p, g]; }
  }
  return [name, ...best[1], best[2], size];
};
document.fonts.load('600 96px Overpass').finally(() => { scene.add(roadNames([
  along('Vidya Mawatha', ...px(585, 560), 5), along('Vidya Mawatha', ...px(800, 459), 5), along('Vidya Mawatha', -158, -136, 5),
  along('Wijerama Mawatha', ...px(858, 312), 5.6), along('Wijerama Mawatha', 167, -86, 5.6), along('Maitland Place', -345, -165, 6), along('Bauddhaloka Mawatha', 118, -196, 5.4)])); wake(); });

// -------------------------------------------------------------------- camera
const camera = new THREE.PerspectiveCamera(42, 1, 1, 4000), controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: !still, dampingFactor: 0.08, zoomToCursor: true, minDistance: 14, maxDistance: 1100, maxPolarAngle: 1.5, screenSpacePanning: false, zoomSpeed: 1.1, rotateSpeed: 0.75 });
const VIEWS = {                                      // x, y, distance, tilt from vertical, bearing the camera looks toward
  overview: ['Whole map', -97, -4, 640, 46, 0], crop: ['Your screenshot area', 6, 20, 440, 46, 8], top: ['Map view, north up', ...px(482, 386), 470, 0.5, 0],
  nibm: ['NIBM', ...px(243, 575), 165, 58, 32], ssc: ['SSC ground', -262, -92, 320, 57, -38], harti: ['HARTI', 6, 82, 230, 52, -18], iesl: ['IESL and Lions Center', ...px(560, 415), 170, 55, 22], junction: ['Wijerama junction', ...px(870, 420), 190, 58, -40] };
const at = (x, y, d, tilt, brg) => { const p = tilt * Math.PI / 180, b = brg * Math.PI / 180, t = new THREE.Vector3(x, 0, -y); return { t, s: new THREE.Spherical(d, p, -b) }; };
const narrow = () => Math.max(1, 1.25 / camera.aspect);
let fly = null;
function go({ t, s }, ms = 1500) {
  const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)), t0 = controls.target.clone();
  let dθ = (s.theta - from.theta) % (2 * Math.PI); if (dθ > Math.PI) dθ -= 2 * Math.PI; if (dθ < -Math.PI) dθ += 2 * Math.PI;
  fly = { from, t0, t, s, dθ, start: performance.now(), ms: still ? 1 : ms, lift: Math.min(120, t0.distanceTo(t) * 0.25) };
}
function stepFly(now) {
  if (!fly) return; const k = Math.min(1, (now - fly.start) / fly.ms), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
  controls.target.lerpVectors(fly.t0, fly.t, e);
  const s = new THREE.Spherical(THREE.MathUtils.lerp(fly.from.radius, fly.s.radius, e) + fly.lift * Math.sin(Math.PI * e), THREE.MathUtils.lerp(fly.from.phi, fly.s.phi, e), fly.from.theta + fly.dθ * e);
  camera.position.setFromSpherical(s).add(controls.target); if (k === 1) fly = null;
}
const stopFly = () => { fly = null; }; canvas.addEventListener('pointerdown', stopFly); canvas.addEventListener('wheel', stopFly, { passive: true });
function show(key, ms) { const [, x, y, d, tilt, b] = VIEWS[key]; go(at(x, y, d * narrow(), tilt, b), ms); history.replaceState(null, '', '#' + key); }

// ------------------------------------------------------------------- picking
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); let sel = null;
const SOURCE = { google: 'Google Maps screenshot', osm: 'OpenStreetMap', openbuildings: 'Google Open Buildings', imagery: 'Satellite imagery, 26 Feb 2026' };
function hit(ev) {
  const r = canvas.getBoundingClientRect(); ptr.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera);
  const h = ray.intersectObjects(buildings.children, false)[0]; return h ? { b: map.buildings[h.object.geometry.attributes.bid.getX(h.face.a)], p: h.point } : { p: ray.ray.intersectPlane(ground, new THREE.Vector3()) };
}
function select(b) {
  if (sel) { scene.remove(sel); sel.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); sel = null; }
  const card = $('#card'); card.hidden = !b; if (!b) return;
  sel = shell(b, roofs); scene.add(sel);
  const m2 = Math.round(b.rings.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(area2(r)), 0)), floors = Math.max(1, Math.round(b.h / 3.3)), row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  card.innerHTML = `<button type="button" aria-label="Close">×</button><h2></h2>${b.part ? '<p class="part"></p>' : ''}<dl>${row('Height', b.hsrc === 'default' ? 'No data, drawn at 4 m' : `About ${Math.round(b.h)} m (${floors} floor${floors > 1 ? 's' : ''})`)}${row('Footprint', `${m2.toLocaleString('en')} m²`)}${row('Outline from', SOURCE[b.src])}${b.hsrc === 'default' ? '' : row('Height from', b.hsrc === 'measured' ? 'Open Buildings height data, 2023' : 'Estimate')}</dl>${b.note ? '<p class="note"></p>' : ''}`;
  card.querySelector('h2').textContent = b.name ?? 'Unnamed building'; if (b.part) card.querySelector('.part').textContent = b.part; if (b.note) card.querySelector('.note').textContent = b.note;
  card.querySelector('button').onclick = () => select(null);
}
let down = null;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, e.button]; });
canvas.addEventListener('pointerup', e => { if (down && down[2] === 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) select(hit(e).b ?? null); down = null; });
canvas.addEventListener('dblclick', e => { const { b, p } = hit(e); if (!p) return; const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.radius = b ? 95 : Math.max(60, s.radius * 0.45); s.phi = Math.max(0.6, Math.min(1.15, s.phi)); go({ t: new THREE.Vector3(p.x, 0, p.z), s }, 1100); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => { if (e.key === 'Escape') select(null); });

// ------------------------------------------------------------------------ ui
const menu = open => { $('.panel').classList.toggle('open', open); $('#menu').setAttribute('aria-expanded', open); $('#menu').textContent = open ? 'Close' : 'Views'; };   // phones only
$('#menu').onclick = () => menu(!$('.panel').classList.contains('open')); canvas.addEventListener('pointerdown', () => menu(false));
const labels = createLabels($('#labels'), map, px);
for (const [k, [name]] of Object.entries(VIEWS)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = () => { show(k); menu(false); }; $('#views').append(b); }
const mats = buildings.children.map(m => m.material);
const LAYERS = {
  names: ['Names', true, on => labels.toggle(on)], trees: ['Trees', true, on => { trees.visible = on; renderer.shadowMap.needsUpdate = true; }], outline: ['Screenshot outline', false, on => { outline.visible = on; }],
  compare: ['Compare with screenshot', false, on => { shot.visible = plan.visible = on; trees.visible = !on && state.trees; labels.toggle(!on && state.names); for (const k of ['names', 'trees']) $('#layer-' + k).disabled = on;
    mats.forEach(m => { m.transparent = on; m.opacity = on ? 0.3 : 1; m.depthWrite = !on; m.needsUpdate = true; }); buildings.children.forEach(m => { m.renderOrder = on ? 7 : 0; m.castShadow = !on && m.name !== 'solar'; }); renderer.shadowMap.needsUpdate = true; if (on) show('top'); }] };
const state = {};
for (const [k, [name, on, fn]] of Object.entries(LAYERS)) {
  const l = document.createElement('label'), i = document.createElement('input'); i.type = 'checkbox'; i.checked = state[k] = on; i.id = 'layer-' + k;
  i.onchange = () => { state[k] = i.checked; fn(i.checked); }; l.append(i, document.createTextNode(name)); $('#layers').append(l); if (k === 'outline') outline.visible = on;
}
$('#compass').onclick = () => { const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.theta = 0; go({ t: controls.target.clone(), s }, 700); };

// ---------------------------------------------------------------------- loop
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const first = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'overview', [, X, Yy, Dd, Ti, Br] = VIEWS[first], a = at(X, Yy, Dd * narrow(), Ti, Br);
controls.target.copy(a.t); camera.position.setFromSpherical(a.s).add(a.t);
const [ex0, ey0, ex1, ey1] = map.meta.extent, needle = $('#compass span');
renderer.shadowMap.needsUpdate = true;
const was = new THREE.Matrix4(); let dirty = 3;       // draw only when something changed; an idle map costs nothing
const wake = () => { dirty = Math.max(dirty, 1); };
for (const e of ['resize', 'click', 'change', 'keydown', 'pointerup', 'visibilitychange', 'focus', 'pageshow']) addEventListener(e, wake, true);
document.fonts.ready.then(() => { wake(); setTimeout(wake, 400); }); THREE.DefaultLoadingManager.onLoad = wake;
setInterval(wake, 1000);                             // safety net: a missed redraw heals itself within a second
let lostTimer; canvas.addEventListener('webglcontextlost', () => { lostTimer = setTimeout(() => window.mapProblem('lost'), 4000); });
canvas.addEventListener('webglcontextrestored', () => { clearTimeout(lostTimer); window.mapProblem(null); renderer.shadowMap.needsUpdate = true; wake(); });
function frame(now = performance.now(), force = true) {
  stepFly(now); const t = controls.target; t.x = THREE.MathUtils.clamp(t.x, ex0, ex1); t.z = THREE.MathUtils.clamp(t.z, -ey1, -ey0); t.y = Math.max(0, Math.min(30, t.y));
  controls.update(); camera.updateMatrixWorld();
  if (!was.equals(camera.matrixWorld)) { was.copy(camera.matrixWorld); dirty = Math.max(dirty, 2); }
  if (!force && !dirty) return; dirty = Math.max(0, dirty - 1);
  const d = camera.position.distanceTo(t); camera.near = Math.max(0.5, d * 0.03); camera.far = d + 2200; camera.updateProjectionMatrix();
  needle.style.transform = `rotate(${controls.getAzimuthalAngle()}rad)`;
  renderer.render(scene, camera); labels.update(camera, d);
}
renderer.setAnimationLoop(now => frame(now, false));
window.map3d = { THREE, scene, camera, controls, renderer, map, show, select, frame };   // handy from the console
