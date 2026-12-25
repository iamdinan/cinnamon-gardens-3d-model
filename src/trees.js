import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './util.js';

function crown(seed) {
  const r = rng(seed), parts = [];
  for (const [x, y, z, s] of [[0, 0.1, 0, 0.82], [0.42, -0.1, 0.2, 0.56], [-0.38, -0.05, 0.3, 0.58], [0.02, -0.08, -0.45, 0.56]]) {
    const g = new THREE.IcosahedronGeometry(s, 1), p = g.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 0.86 + r() * 0.26);
      const f = seen.get(k); p.setXYZ(i, p.getX(i) * f + x, p.getY(i) * f * 0.78 + y, p.getZ(i) * f + z);
    }
    g.deleteAttribute('uv'); parts.push(g);
  }
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}

export function createTrees(map) {
  const g = new THREE.Group(), kinds = [1, 2, 3], byKind = kinds.map(() => []);
  map.trees.forEach((t, i) => byKind[i % kinds.length].push([...t, i]));
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1, 1, 5).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#7b6450' }), map.trees.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(); let n = 0;
  kinds.forEach((k, ki) => {
    const im = new THREE.InstancedMesh(crown(k), new THREE.MeshLambertMaterial({ flatShading: true }), byKind[ki].length);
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
