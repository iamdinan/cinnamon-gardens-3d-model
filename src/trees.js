import * as THREE from 'three';
import { rng } from './util.js';

const SQUASH = 0.78, BLOBS = [[0, 0.1, 0, 0.82], [0.42, -0.1, 0.2, 0.56], [-0.38, -0.05, 0.3, 0.58], [0.02, -0.08, -0.45, 0.56]];   // centre and size of the four clumps

/** One crown: four rough clumps, darker underneath and in the creases. Corners are shared and faces buried inside left out, as there are thousands of these. */
function crown(seed) {
  const r = rng(seed), g = new THREE.BufferGeometry(), position = [], normal = [], color = [], index = [], within = [], v = new THREE.Vector3(), { smoothstep } = THREE.MathUtils;
  BLOBS.forEach(([x, y, z, s], me) => {
    const p = new THREE.IcosahedronGeometry(s, 1).attributes.position, seen = new Map(), face = [];
    for (let i = 0; i < p.count; i++) {
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map(q => q.toFixed(3)).join();
      if (!seen.has(k)) {
        const f = 0.86 + r() * 0.26; v.set(p.getX(i) * f + x, p.getY(i) * f * SQUASH + y, p.getZ(i) * f + z);
        const near = Math.min(...BLOBS.map(([a, b, c, q], j) => (j === me ? 9 : Math.hypot(v.x - a, (v.y - b) / SQUASH, v.z - c) / q)));     // below 1: inside another clump
        const shade = (0.72 + 0.34 * smoothstep(v.y, -0.5, 0.55)) * (0.72 + 0.28 * smoothstep(near, 0.8, 1.35));
        seen.set(k, within.push(near < 0.78) - 1); position.push(v.x, v.y, v.z); color.push(shade, shade, shade);
        v.set(v.x, (v.y + 0.35) / SQUASH, v.z).normalize(); normal.push(v.x, v.y, v.z);          // as if the crown were one dome
      }
      face.push(seen.get(k)); if (face.length === 3) { if (!face.every(q => within[q])) index.push(...face); face.length = 0; }
    }
  });
  for (const [k, q] of Object.entries({ position, normal, color })) g.setAttribute(k, new THREE.Float32BufferAttribute(q, 3));
  return g.setIndex(index);
}

/** Lit half as a dome, half facet by facet: leafy rather than cut stone. */
function leaves() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( normal + normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ) );'); };
  return m;
}

export function createTrees(map) {
  const g = new THREE.Group(), kinds = [1, 2, 3], byKind = kinds.map(() => []);
  map.trees.forEach((t, i) => byKind[i % kinds.length].push([...t, i]));
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1, 1, 5, 1, true).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#7b6450' }), map.trees.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(); let n = 0;
  const green = leaves();
  kinds.forEach((k, ki) => {
    const im = new THREE.InstancedMesh(crown(k), green, byKind[ki].length);
    byKind[ki].forEach(([x, y, r0, id], i) => {
      const r = r0 * 0.9;
      const e = rng(id + 5), h = 1.4 + r * (0.75 + e() * 0.4); q.setFromAxisAngle(up, e() * 6.28);
      im.setMatrixAt(i, m.compose(new THREE.Vector3(x, h + r * 0.55, -y), q, new THREE.Vector3(r, r * (0.85 + e() * 0.25), r)));
      im.setColorAt(i, c.setHSL(0.255 + e() * 0.075, 0.34 + e() * 0.16, 0.13 + e() * 0.1));
      trunk.setMatrixAt(n++, m.compose(new THREE.Vector3(x, 0, -y), q, new THREE.Vector3(0.1 * r, h + r * 0.2, 0.1 * r)));
    });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im);
  });
  trunk.castShadow = true; trunk.frustumCulled = false; g.add(trunk); return g;
}
