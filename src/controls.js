import * as THREE from 'three';

const { clamp, degToRad } = THREE.MathUtils;
// by position on the keyboard, so that they sit together on any layout
const MOVE = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };   // right, ahead
const TURN = { KeyQ: [1, 0], KeyE: [-1, 0], KeyR: [0, -1], KeyF: [0, 1] };                                                                                   // heading, tilt from vertical
const NEAR = 14, LOW = 1.5, EASE = 12;               // closest view in metres, lowest in radians from vertical; how briskly the camera follows, per second

/**
 * Strategy-game camera: it looks at a spot on the ground, and that spot can be taken anywhere on the map.
 *
 * Mouse: drag moves the ground along, right-drag (or Shift and drag) turns and tilts, the wheel zooms to the pointer.
 * Keys: WASD or arrows move, Q and E turn, R and F tilt, + and - zoom.
 * Touch: one finger moves; two pinch and twist or, sliding up or down together, tilt.
 *
 * `centre` says where in the window the spot is drawn. `onInput` is called whenever someone takes over.
 */
export function createControls(camera, canvas, [x0, y0, x1, y1], { centre, still, onInput }) {
  const view = () => ({ t: new THREE.Vector3(), s: new THREE.Spherical() }), now = view(), goal = view();   // where the camera is, and where it is heading
  const both = f => { f(now); f(goal); }, down = new Map(), held = new Set(), speed = new THREE.Vector3(); let grip = null, turned = -Infinity;      // grip: what the pointers are doing
  const controls = { t: now.t, s: now.s, maxDistance: 1100, update, set({ t, s }) { both(v => { v.t.copy(t); v.s.copy(s); keep(v); }); } };

  function keep({ t, s }) { t.set(clamp(t.x, x0, x1), 0, clamp(t.z, -y1, -y0)); s.radius = clamp(s.radius, NEAR, controls.maxDistance); s.phi = clamp(s.phi, 0, LOW); }
  /** Metres to the right and ahead, as the camera sees them, as a step across the ground. */
  const step = (theta, right, ahead) => { const c = Math.cos(theta), n = Math.sin(theta); return new THREE.Vector3(right * c - ahead * n, 0, -right * n - ahead * c); };
  /** The ground under a window position. Sight lines near the horizon are cut short, or the map would race away under the pointer. */
  const ground = ({ t, s }, [x, y]) => {
    const [cx, cy] = centre(), f = cy / Math.tan(degToRad(camera.fov / 2)), a = (x - cx) / f, b = (cy - y) / f, tilt = Math.min(s.phi, 1.25), c = Math.cos(tilt), n = Math.sin(tilt);
    const k = s.radius * c / Math.max(c - n * b, c / 3); return step(s.theta, k * a, k * (c * b + n) - s.radius * n).add(t);
  };
  /** Zooms so that the ground under a window position stays there. */
  const zoom = (k, p) => { const r = clamp(goal.s.radius * k, NEAR, controls.maxDistance); goal.t.lerp(ground(goal, p), 1 - r / goal.s.radius); goal.s.radius = r; keep(goal); };

  /** Carries out what the pointers have done since the last call. */
  function settle() {
    const [one, two] = down.values(); if (!one) return; const { was: a, at: b } = one, rate = 1.5 * Math.PI / innerHeight;
    if (two) {
      const { was: c, at: d } = two, mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], gap = (p, q) => Math.max(1, Math.hypot(q[0] - p[0], q[1] - p[1])), way = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
      if (!grip) {                                   // their first few pixels tell what two fingers are up to, and that holds until they lift
        const [x, y, u, v] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]].map(Math.abs), p = Math.hypot(x, y), q = Math.hypot(u, v); if (Math.min(p, q) < 4 && Math.max(p, q) < 16) return;
        grip = x < y && u < v && Math.abs(b[1] - a[1] - d[1] + c[1]) < Math.min(y, v) ? 'tilt' : 'pinch';
      }
      if (grip === 'tilt') goal.s.phi -= (b[1] - a[1] + d[1] - c[1]) / 2 * rate;
      else {                                         // the ground between the fingers stays between them
        const hold = ground(now, mid(a, c)), twist = way(b, d) - way(a, c); both(v => { v.s.theta += Math.atan2(Math.sin(twist), Math.cos(twist)); v.s.radius *= gap(a, c) / gap(b, d); keep(v); });
        hold.sub(ground(now, mid(b, d))); both(v => v.t.add(hold));
      }
    } else if (grip === 'turn') { goal.s.theta -= (b[0] - a[0]) * rate; goal.s.phi -= (b[1] - a[1]) * rate; }
    else { const d = ground(now, a).sub(ground(now, b)); both(v => v.t.add(d)); }
    both(keep); for (const p of down.values()) p.was = p.at;
  }
  canvas.addEventListener('pointerdown', e => {
    settle(); onInput(); if (e.isPrimary) down.clear();                                                       // a first finger; any still listed never reported lifting
    canvas.setPointerCapture(e.pointerId); grip = down.size ? null : e.button > 0 || e.shiftKey || e.ctrlKey || e.metaKey ? 'turn' : 'move';
    const p = [e.clientX, e.clientY]; down.set(e.pointerId, { was: p, at: p }); goal.t.copy(now.t); goal.s.copy(now.s); speed.set(0, 0, 0);      // taking hold stops any glide
  });
  canvas.addEventListener('pointermove', e => { const p = down.get(e.pointerId); if (!p) return; if (e.pointerType === 'mouse' && !e.buttons) up(e); else p.at = [e.clientX, e.clientY]; });
  function up(e) {
    settle(); if (!down.delete(e.pointerId) || down.size) return;
    if (grip === 'turn') turned = performance.now(); else if (grip === 'move' && !still) { goal.t.addScaledVector(speed, 1 / EASE); keep(goal); }      // let go, and the map glides on
  }
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, up);
  addEventListener('contextmenu', e => { if (e.target === canvas || performance.now() - turned < 300) e.preventDefault(); });      // a right-drag may end over the panel
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); onInput(); const px = e.deltaY * [1, 33, innerHeight][e.deltaMode];                   // wheels count in pixels, lines or pages
    zoom(Math.exp(clamp(px * (e.ctrlKey ? 0.01 : 0.0015), -0.3, 0.3)), [e.clientX, e.clientY]);              // a pinch on a touchpad arrives as Ctrl and wheel
  }, { passive: false });

  /** Held keys push the camera's goal along; crossing the window takes a second or two at any height. */
  function drive(dt) {
    const go = [0, 0], turn = [0, 0]; for (const k of held) (MOVE[k] ?? TURN[k]).forEach((v, i) => { (MOVE[k] ? go : turn)[i] += v; });
    const far = 0.8 * goal.s.radius * dt / (Math.hypot(...go) || 1); goal.t.add(step(now.s.theta, go[0] * far, go[1] * far));
    goal.s.theta += Math.sign(turn[0]) * 1.4 * dt; goal.s.phi += Math.sign(turn[1]) * 0.8 * dt; keep(goal);
  }
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) { held.clear(); return; }                                         // a browser shortcut
    const way = { '+': -1, '=': -1, '-': 1 }[e.key]; if (!way && !(e.code in MOVE) && !(e.code in TURN)) return;
    e.preventDefault(); onInput(); document.activeElement.blur();                                             // the keys are the map's now, not the last button's
    if (way) zoom(Math.exp(way * (e.repeat ? 0.05 : 0.14)), centre()); else if (!held.has(e.code)) { held.add(e.code); drive(0.05); }      // even the shortest tap moves
  });
  addEventListener('keyup', e => held.delete(e.code)); addEventListener('blur', () => held.clear());

  function update(dt) {
    const from = now.t.clone(); settle(); if (down.size && dt) speed.lerp(now.t.clone().sub(from).divideScalar(dt), 0.35);
    if (held.size) drive(dt);
    const { t, s } = now, e = still ? 1 : 1 - Math.exp(-EASE * dt), r = goal.s.radius - s.radius, phi = goal.s.phi - s.phi, theta = goal.s.theta - s.theta;
    if (t.distanceTo(goal.t) + Math.abs(r) + s.radius * (Math.abs(phi) + Math.abs(theta)) < s.radius * 2e-4) { t.copy(goal.t); s.copy(goal.s); }      // arrived: an idle map stops drawing
    else { t.lerp(goal.t, e); s.radius += r * e; s.phi += phi * e; s.theta += theta * e; }
    camera.position.setFromSpherical(s).add(t); camera.rotation.set(s.phi - Math.PI / 2, s.theta, 0, 'YXZ'); camera.updateMatrixWorld();
  }
  return controls;
}
