import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '@fontsource/overpass/latin-400.css';
import '@fontsource/overpass/latin-600.css';
import '@fontsource/overpass/latin-800.css';
import './style.css';
import map from './data/map.json';
import roofs from './data/roofs.json';
import shotUrl from './assets/screenshot.png';
import { createBuildings, shell, storeys } from './buildings.js';
import { createGround, cropOutline, faceRoadNames, footprints, roadNames, screenshotPlane } from './ground.js';
import { createTrees } from './trees.js';
import { createLabels } from './labels.js';
import { fitSlab } from './framing.js';
import { area2, canvasTexture } from './util.js';

const $ = s => document.querySelector(s), canvas = $('#scene');
const px = (x, y) => [(x - map.meta.shot.tx) / map.meta.shot.s, (map.meta.shot.ty - y) / map.meta.shot.s];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------- renderer
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { window.mapProblem('webgl'); throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), haze = '#d3dedc'; scene.fog = new THREE.Fog(haze, 700, 2200);
scene.background = canvasTexture(4, 256, (g, w, h) => { const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#c2d4da'); sky.addColorStop(0.5, haze); sky.addColorStop(1, '#dee4dc'); g.fillStyle = sky; g.fillRect(0, 0, w, h); }, { repeat: false });

// Mid-afternoon late-December sun over Colombo: south-west, about 45 degrees up. Enough sky light to read the shaded sides.
scene.add(new THREE.HemisphereLight('#e8eff3', '#b8ab92', 1.75));
const sun = new THREE.DirectionalLight('#ffefd6', 3.4); sun.position.set(-97 - 330, 470, 330); sun.target.position.set(-97, 0, 10); sun.castShadow = true;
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
let streets = null;
document.fonts.load('600 96px Overpass').finally(() => { scene.add(streets = roadNames([
  along('Vidya Mawatha', ...px(585, 560), 5), along('Vidya Mawatha', ...px(800, 459), 5), along('Vidya Mawatha', -158, -136, 5),
  along('Wijerama Mawatha', ...px(858, 312), 5.6), along('Wijerama Mawatha', 167, -86, 5.6), along('Maitland Place', -345, -165, 6), along('Bauddhaloka Mawatha', 118, -196, 5.4)])); wake(); });

// -------------------------------------------------------------------- camera
const camera = new THREE.PerspectiveCamera(42, 1, 1, 4000), controls = new OrbitControls(camera, canvas), [ex0, ey0, ex1, ey1] = map.meta.extent;
Object.assign(controls, { enableDamping: !still, dampingFactor: 0.08, zoomToCursor: true, minDistance: 14, maxPolarAngle: 1.5, screenSpacePanning: false, zoomSpeed: 1.1, rotateSpeed: 0.75, keyPanSpeed: 40, keyRotateSpeed: 6 });
controls.listenToKeyEvents(canvas);                  // arrows pan, with Shift they orbit
const VIEWS = {                                      // x, y, distance, tilt from vertical, bearing the camera looks toward
  overview: ['Whole map'], crop: ['Your screenshot area', 6, 20, 440, 46, 8], top: ['Map view, north up', ...px(482, 386), 470, 0.5, 0],
  nibm: ['NIBM', ...px(243, 575), 165, 58, 32], ssc: ['SSC ground', -262, -92, 320, 57, -38], harti: ['HARTI', 6, 82, 230, 52, -18], iesl: ['IESL and Lions Center', ...px(560, 415), 170, 55, 22], junction: ['Wijerama junction', ...px(870, 420), 190, 58, -40] };
const rad = THREE.MathUtils.degToRad, at = (x, y, d, tilt, brg) => ({ t: new THREE.Vector3(x, 0, -y), s: new THREE.Spherical(d, rad(tilt), -rad(brg)) });
let pad = 0;                                         // width the panel takes from the window; views are centred in what is left
/** The whole map, clear of the title, panel and credits. Turned to look east on tall screens, where it then fits half as large again. */
function wholeMap() {
  const box = q => $(q).getBoundingClientRect(), panel = box('#panel'), cx = (innerWidth - pad) / 2, cy = innerHeight / 2, tall = innerHeight > 1.25 * innerWidth;
  const room = { left: 16 - cx, right: y => (pad && cy - y < panel.bottom + 12 ? panel.left : innerWidth) - 16 - cx, top: cy - box('.title').bottom - 30, bottom: cy - box('footer').top + 14 };
  return fitSlab(map.meta.extent, rad(42), rad(tall ? 90 : 0), room, cy / Math.tan(rad(camera.fov / 2)));
}
const narrow = () => Math.max(1, 1.25 * innerHeight / (innerWidth - pad));     // step back when there is less width than the views were composed for
const pose = key => { if (key === 'overview') return wholeMap(); const [, x, y, d, tilt, brg] = VIEWS[key]; return at(x, y, d * narrow(), tilt, brg); };
let here = null; const home = new THREE.Vector3();   // the view the camera rests at, until it is moved
function mark(key) { here = key; [...$('#views').children].forEach((b, i) => { if (Object.keys(VIEWS)[i] === key) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); }
function place(key) { const { t, s } = pose(key); controls.target.copy(t); camera.position.copy(home.setFromSpherical(s).add(t)); mark(key); }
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
function show(key, ms) { const to = pose(key); go(to, ms); home.setFromSpherical(to.s).add(to.t); mark(key); history.replaceState(null, '', '#' + key); }
addEventListener('hashchange', () => { const key = location.hash.slice(1); if (VIEWS[key]) show(key); });
canvas.addEventListener('keydown', e => {
  if (e.key.startsWith('Arrow')) stopFly(); if (e.ctrlKey || e.metaKey) return;
  if (e.key === '+' || e.key === '=') { stopFly(); controls.dollyIn(0.87); } else if (e.key === '-') { stopFly(); controls.dollyOut(0.87); }
});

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
  const m2 = Math.round(b.rings.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(area2(r)), 0)), floors = storeys(b), row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  card.innerHTML = `<button type="button" aria-label="Close">×</button><h2></h2>${b.part ? '<p class="part"></p>' : ''}<dl>${row('Height', b.hsrc === 'default' ? 'No data, drawn at 4 m' : `About ${Math.round(b.h)} m${floors ? ` (${floors} floor${floors > 1 ? 's' : ''})` : ''}`)}${row('Footprint', `${m2.toLocaleString('en')} m²`)}${row('Outline from', SOURCE[b.src])}${b.hsrc === 'default' ? '' : row('Height from', b.hsrc === 'measured' ? 'Open Buildings height data, 2023' : 'Estimate')}</dl>${b.note ? '<p class="note"></p>' : ''}`;
  card.querySelector('h2').textContent = b.name ?? 'Unnamed building'; if (b.part) card.querySelector('.part').textContent = b.part; if (b.note) card.querySelector('.note').textContent = b.note;
  card.querySelector('button').onclick = () => select(null);
}
let down = null;
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, e.button]; });
canvas.addEventListener('pointerup', e => { if (down && down[2] === 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) select(hit(e).b ?? null); down = null; });
canvas.addEventListener('dblclick', e => { const { b, p } = hit(e); if (!p) return; const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); s.radius = b ? 95 : Math.max(60, s.radius * 0.45); s.phi = Math.max(0.6, Math.min(1.15, s.phi)); go({ t: new THREE.Vector3(p.x, 0, p.z), s }, 1100); });
let over = null;                                     // last mouse position still to be checked for a building underneath
canvas.addEventListener('pointermove', e => { over = e.pointerType === 'mouse' && !e.buttons ? e : null; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => { if (e.key === 'Escape') select(null); });

// ------------------------------------------------------------------------ ui
const menu = open => { $('.panel').classList.toggle('open', open); $('#menu').setAttribute('aria-expanded', open); $('#menu').textContent = open ? 'Close' : 'Views'; };   // phones only
$('#menu').onclick = () => menu(!$('.panel').classList.contains('open')); canvas.addEventListener('pointerdown', () => menu(false));
const labels = createLabels($('#labels'), map, px, () => wake());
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
function resize() {
  const w = innerWidth, h = innerHeight; pad = getComputedStyle($('#menu')).display === 'none' ? w - $('#panel').getBoundingClientRect().left : 0;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.setViewOffset(w, h, pad / 2, 0, w, h);
  controls.maxDistance = Math.max(1100, pose('overview').s.radius * 1.2); if (here && !fly) place(here);      // a view nobody has moved stays framed
}
place(VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'overview'); addEventListener('resize', resize); resize();
const needle = $('#compass span');
renderer.shadowMap.needsUpdate = true;
const was = new THREE.Matrix4(); let dirty = 3;       // draw only when something changed; an idle map costs nothing
const wake = () => { dirty = Math.max(dirty, 1); };
for (const e of ['resize', 'click', 'change', 'keydown', 'pointerup', 'visibilitychange', 'focus', 'pageshow']) addEventListener(e, wake, true);
document.fonts.ready.then(() => { wake(); setTimeout(wake, 400); }); THREE.DefaultLoadingManager.onLoad = wake;
setInterval(wake, 1000);                             // safety net: a missed redraw heals itself within a second
let lostTimer; canvas.addEventListener('webglcontextlost', () => { lostTimer = setTimeout(() => window.mapProblem('lost'), 4000); });
canvas.addEventListener('webglcontextrestored', () => { clearTimeout(lostTimer); window.mapProblem(null); renderer.shadowMap.needsUpdate = true; wake(); });
function frame(now = performance.now(), force = true) {
  stepFly(now); controls.update();
  // Stop at the map's edge. The camera moves back with its target; moving the target alone would swing the view round.
  const t = controls.target, out = t.clone(); t.set(THREE.MathUtils.clamp(t.x, ex0, ex1), THREE.MathUtils.clamp(t.y, 0, 30), THREE.MathUtils.clamp(t.z, -ey1, -ey0)); camera.position.add(t).sub(out); camera.updateMatrixWorld();
  if (here && !fly && camera.position.distanceTo(home) > 1) mark(null);
  if (over && !fly) { canvas.classList.toggle('over', !!hit(over).b); over = null; }
  if (!was.equals(camera.matrixWorld)) { was.copy(camera.matrixWorld); dirty = Math.max(dirty, 2); }
  if (!force && !dirty) return; dirty = Math.max(0, dirty - 1);
  const d = camera.position.distanceTo(t); camera.near = Math.max(0.5, d * 0.03); camera.far = d + 2200; camera.updateProjectionMatrix();
  scene.fog.near = Math.max(700, d + 60); scene.fog.far = scene.fog.near + 1500;      // haze begins beyond the middle of the map, however far back the camera is
  if (streets) faceRoadNames(streets, controls.getAzimuthalAngle());
  needle.style.transform = `rotate(${controls.getAzimuthalAngle()}rad)`;
  renderer.render(scene, camera); labels.update(camera);
}
renderer.setAnimationLoop(now => frame(now, false));
window.map3d = { THREE, scene, camera, controls, renderer, map, show, select, frame };   // handy from the console
