import * as THREE from 'three';

/**
 * Camera pose that shows the whole slab as large as the free part of the window allows.
 *
 * `room` describes that free part in pixels from the optical centre, x to the right and y up:
 * `top` and `bottom` are the usable rows, `left` and `right(y)` the usable columns (the panel
 * only narrows the rows it stands in). `focal` is the focal length in pixels.
 */
export function fitSlab([x0, y0, x1, y1], tilt, bearing, room, focal) {
  const s = new THREE.Spherical(640, tilt, -bearing), t = new THREE.Vector3((x0 + x1) / 2, 0, -(y0 + y1) / 2);
  const back = new THREE.Vector3().setFromSphericalCoords(1, s.phi, s.theta), right = new THREE.Vector3(Math.cos(s.theta), 0, -Math.sin(s.theta));
  const up = back.clone().cross(right), ahead = new THREE.Vector3(-Math.sin(s.theta), 0, -Math.cos(s.theta));

  const rim = [];                                    // points round the edge, at ground and at tree height
  for (let i = 0; i <= 8; i++) for (const h of [0, 12]) {
    const x = x0 + (x1 - x0) * i / 8, y = y0 + (y1 - y0) * i / 8;
    rim.push([x, h, -y0], [x, h, -y1], [x0, h, -y], [x1, h, -y]);
  }

  // Project the rim, slide it into the middle of the room, grow or shrink it by the slack that is left, repeat.
  for (let n = 0; n < 60; n++) {
    let lo = -Infinity, hi = Infinity, w = -Infinity, e = Infinity, top = -Infinity, low = Infinity;
    for (const p of rim) {
      const q = new THREE.Vector3(...p).sub(t), scale = focal / (s.radius - q.dot(back)), x = q.dot(right) * scale, y = q.dot(up) * scale;
      lo = Math.max(lo, room.left - x); hi = Math.min(hi, room.right(y) - x);     // how far it may slide left and right
      w = Math.max(w, x); e = Math.min(e, x); top = Math.max(top, y); low = Math.min(low, y);
    }
    const metres = s.radius / focal, wide = w - e, tall = top - low;
    t.addScaledVector(right, -(lo + hi) / 2 * metres);
    t.addScaledVector(ahead, ((top + low) - (room.top + room.bottom)) / 2 * metres / Math.cos(tilt));
    s.radius *= 1 - 0.5 * Math.min((hi - lo) / wide, (room.top - room.bottom - tall) / tall);
  }
  return { t, s };
}
