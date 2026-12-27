// The objects of a plant that share a material, drawn in one call: the number
// of draws, not that of triangles, is what slows a large plant down. Same idea
// as solstice-gui (its ADR 0009), simpler here: "solstice -g" places the
// vertices, and nothing is edited.
import * as THREE from 'three';

/**
 * One geometry for `groups` (of parseObj(), on its array `vertices`), one after
 * the other: { positions, index, ranges }, `ranges` giving the { start, count }
 * of each group in `index`. Only the vertices in use are copied, once per
 * group, so that normals are not smoothed from an object to another.
 */
export function mergeGroups(vertices, groups) {
  const remap = new Int32Array(vertices.length / 3).fill(-1);
  const index = new Uint32Array(groups.reduce((n, g) => n + g.faces.length, 0));
  const ranges = [];
  const used = [];
  let start = 0;
  for (const { faces } of groups) {
    const first = used.length;
    for (let k = 0; k < faces.length; k += 1) {
      const v = faces[k];
      if (remap[v] < 0) {
        remap[v] = used.length;
        used.push(v);
      }
      index[start + k] = remap[v];
    }
    for (let i = first; i < used.length; i += 1) remap[used[i]] = -1;
    ranges.push({ start, count: faces.length });
    start += faces.length;
  }
  const positions = new Float32Array(used.length * 3);
  used.forEach((v, i) => {
    for (let c = 0; c < 3; c += 1) positions[3 * i + c] = vertices[3 * v + c];
  });
  return { positions, index, ranges };
}

/** Bounding box of the vertices of a range of `index`. */
function rangeBox(positions, index, { start, count }) {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (let k = start; k < start + count; k += 1) {
    box.expandByPoint(point.fromArray(positions, 3 * index[k]));
  }
  return box;
}

/** Objects drawn in one call, that can be hidden one by one. */
export class MergedMesh extends THREE.Mesh {
  constructor(vertices, groups, material) {
    const { positions, index, ranges } = mergeGroups(vertices, groups);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    super(geometry, material);
    /** One per group, in their order. */
    this.objects = groups.map((g, i) => ({
      name: g.name,
      material: g.material,
      visible: true,
      ...ranges[i],
      box: rangeBox(positions, index, ranges[i]),
    }));
  }

  /**
   * Show the objects for which `isVisible(name)`, hide the others: their
   * triangles become points, which draw nothing. Still a single call.
   */
  show(isVisible) {
    const { index } = this.geometry;
    for (const object of this.objects) {
      const visible = isVisible(object.name);
      if (visible === object.visible) continue;
      object.visible = visible;
      const { start, count } = object;
      if (visible) {
        index.array.set(object.faces, start);
        object.faces = null;
      } else {
        object.faces = index.array.slice(start, start + count);
        index.array.fill(object.faces[0], start, start + count);
      }
      index.addUpdateRange(start, count);
      index.needsUpdate = true;
    }
  }

  /**
   * Only the triangles of the objects whose box the ray crosses (a sphere
   * would be far too large for a trough or a tube); none if hidden.
   */
  raycast(raycaster, hits) {
    const { geometry } = this;
    const { start, count } = geometry.drawRange;
    for (const object of this.objects) {
      if (!object.visible || !raycaster.ray.intersectsBox(object.box)) continue;
      geometry.setDrawRange(object.start, object.count);
      super.raycast(raycaster, hits);
    }
    geometry.setDrawRange(start, count);
  }
}
