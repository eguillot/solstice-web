// 3D view of a solar plant: geometry dumped by "solstice -g", receiver flux
// maps and sampled radiative paths. Z is up, as in Solstice.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FlyControls } from './flycontrols.js';
import { colormap } from './colormap.js';
import { mapPlane } from './fluxmap.js';

const MATERIAL_COLORS = {
  mirror: 0x9fc7e8,
  matte: 0xb8b2a7,
  dielectric: 0x88d0c8,
  thin_dielectric: 0x88d0c8,
  virtual: 0x6fdc8c,
  default: 0xb0b0b0,
};

/**
 * The vertices a group of triangles uses, and its faces re-indexed on them.
 * `remap` (one entry per vertex of `vertices`, all -1) is restored on return.
 */
function compactGroup(vertices, faces, remap) {
  const used = [];
  const index = new Uint32Array(faces.length);
  for (let k = 0; k < faces.length; k += 1) {
    const v = faces[k];
    if (remap[v] < 0) {
      remap[v] = used.length;
      used.push(v);
    }
    index[k] = remap[v];
  }
  const positions = new Float32Array(used.length * 3);
  used.forEach((v, i) => {
    positions.set(vertices.subarray(v * 3, v * 3 + 3), i * 3);
    remap[v] = -1;
  });
  return { positions, index: used.length <= 65536 ? Uint16Array.from(index) : index };
}

export class PlantViewer {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1d2330);
    THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1e6);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(-80, -120, 80);
    // Two ways to move, one at a time (setNavigation).
    const canvas = this.renderer.domElement;
    canvas.tabIndex = 0; // the keys of the fly mode
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.raycaster = new THREE.Raycaster();
    this.fly = new FlyControls(this.camera, canvas, {
      distanceAt: (x, y) => this.distanceAt(x, y) ?? this.nearest(),
    });
    this.setNavigation('fly');

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 1.6));
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.8);
    this.sunLight.position.set(1, -1, 2);
    this.scene.add(this.sunLight);

    this.geometryGroup = new THREE.Group();
    this.mapsGroup = new THREE.Group();
    this.pathsGroup = new THREE.Group();
    this.sunGroup = new THREE.Group();
    this.scene.add(this.geometryGroup, this.mapsGroup, this.pathsGroup, this.sunGroup);
    this.axes = new THREE.AxesHelper(10);
    this.scene.add(this.axes);

    this.hiddenByMaps = new Set();
    // Thumbnails of receiver maps (thumbnails()), until the next geometry.
    this.thumbnailCache = new WeakMap();

    // Hidden (display: none: Editor layout, another result tab): no size, no
    // rendering, so that a hidden view costs nothing on battery.
    this.visible = false;
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = container;
      this.visible = w > 0 && h > 0;
      if (!this.visible) return;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(container);
    resize();

    const loop = () => {
      if (this.visible) {
        (this.navigation === 'fly' ? this.fly : this.orbit).update();
        this.renderer.render(this.scene, this.camera);
      }
      requestAnimationFrame(loop);
    };
    loop();
  }

  static clear(group) {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) [].concat(o.material).forEach((m) => m.dispose());
      });
    }
  }

  /** Display the meshes of parseObj(). */
  setGeometry(mesh, { fit = true } = {}) {
    PlantViewer.clear(this.geometryGroup);
    this.thumbnailCache = new WeakMap();
    // The OBJ holds one vertex array for all groups: give each group only the
    // vertices it uses. Sharing the whole array made every group compute
    // normals over, and upload, all the vertices (gigabytes for a field of a
    // few hundred heliostats).
    const remap = new Int32Array(mesh.vertices.length / 3).fill(-1);
    for (const g of mesh.groups) {
      const { positions, index } = compactGroup(mesh.vertices, g.faces, remap);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      geometry.computeVertexNormals();
      const isVirtual = g.material === 'virtual';
      const material = new THREE.MeshStandardMaterial({
        color: MATERIAL_COLORS[g.material] ?? MATERIAL_COLORS.default,
        metalness: g.material === 'mirror' ? 0.3 : 0.0,
        roughness: g.material === 'mirror' ? 0.35 : 0.85,
        side: THREE.DoubleSide,
        transparent: isVirtual,
        opacity: isVirtual ? 0.35 : 1,
        depthWrite: !isVirtual,
      });
      const object = new THREE.Mesh(geometry, material);
      object.name = g.name;
      object.userData.material = g.material;
      object.visible = !this.hiddenByMaps.has(g.name);
      this.geometryGroup.add(object);
    }
    if (fit) this.fit();
  }

  /** 'fly' (through the scene) or 'orbit' (around a point): the same view. */
  setNavigation(mode) {
    this.navigation = mode;
    this.fly.enabled = mode === 'fly';
    this.orbit.enabled = mode === 'orbit';
    this.fly.release();
    if (mode === 'orbit') this.place(this.camera.position.clone(), this.sight());
  }

  /** Distance to the geometry at a point of the view (NDC), null for none. */
  distanceAt(x, y) {
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const [hit] = this.raycaster.intersectObject(this.geometryGroup);
    return hit ? hit.distance : null;
  }

  /**
   * Distance to the nearest object seen around the middle of the view; if
   * there is none, to the middle of the scene.
   */
  nearest() {
    const seen = [];
    for (const x of [-0.5, 0, 0.5]) {
      for (const y of [-0.5, 0, 0.5]) seen.push(this.distanceAt(x, y) ?? Infinity);
    }
    const distance = Math.min(...seen);
    if (Number.isFinite(distance)) return distance;
    return this.sceneCenter ? this.camera.position.distanceTo(this.sceneCenter) : null;
  }

  /** The point the camera looks at: on the geometry, if there is any there. */
  sight() {
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    const distance = this.distanceAt(0, 0) ?? (this.sceneSize ?? 100) / 3;
    return direction.multiplyScalar(distance).add(this.camera.position);
  }

  /** The camera as { position, target }, for viewpoints.js. */
  viewpoint() {
    const target = this.navigation === 'fly' ? this.sight() : this.orbit.target;
    return { position: this.camera.position.toArray(), target: target.toArray() };
  }

  /** Go to a viewpoint(). */
  goTo({ position, target }) {
    this.place(new THREE.Vector3(...position), new THREE.Vector3(...target));
  }

  /** Put the camera at `position`, looking at `target`. */
  place(position, target) {
    // Drop the inertia of a drag still damping out (a flick on a touch
    // screen), which would keep turning the new view.
    this.orbit.enableDamping = false;
    this.orbit.update();
    this.orbit.enableDamping = true;
    this.orbit.target.copy(target);
    this.camera.position.copy(position);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  fit() {
    const box = new THREE.Box3().setFromObject(this.geometryGroup);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dir = new THREE.Vector3(-0.55, -0.85, 0.6).normalize();
    this.place(center.clone().addScaledVector(dir, size * 0.9), center);
    this.fly.size = size;
    this.camera.near = size / 1000;
    this.camera.far = size * 100;
    this.camera.updateProjectionMatrix();
    this.axes.scale.setScalar(size / 20);
    this.sceneSize = size;
    this.sceneCenter = center;
  }

  /** Draw the sun direction (vector pointing from the sun to the scene). */
  setSun(vector) {
    PlantViewer.clear(this.sunGroup);
    if (!vector) return;
    const d = new THREE.Vector3(...vector).normalize();
    this.sunLight.position.copy(d.clone().negate());
    const size = this.sceneSize ?? 100;
    const center = this.sceneCenter ?? new THREE.Vector3();
    const origin = center.clone().addScaledVector(d, -size * 0.6);
    const arrow = new THREE.ArrowHelper(d, origin, size * 0.3, 0xffd34d, size * 0.04, size * 0.02);
    this.sunGroup.add(arrow);
  }

  /**
   * Color receiver maps. `maps` are parsed VTK receiver maps, `field` the
   * cell data array to display, `palette` a colormap.js palette name.
   * Returns the [min, max] of the values.
   */
  setReceiverMaps(maps, field, { palette } = {}) {
    PlantViewer.clear(this.mapsGroup);
    this.hiddenByMaps.clear();
    let min = Infinity;
    let max = -Infinity;
    const selected = [];
    for (const map of maps) {
      const data = map.cellData.find((c) => c.name === field);
      if (!data) continue;
      selected.push([map, data]);
      for (let c = 0; c < map.polygons.length; c += 1) {
        const v = data.values[c * data.components];
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    if (!selected.length) {
      this.geometryGroup.children.forEach((o) => {
        o.visible = true;
      });
      return null;
    }
    const range = max > min ? max - min : 1;
    for (const [map, data] of selected) {
      const nTri = map.polygons.length;
      const pos = new Float32Array(nTri * 9);
      const col = new Float32Array(nTri * 9);
      for (let c = 0; c < nTri; c += 1) {
        const [r, g, b] = colormap((data.values[c * data.components] - min) / range, palette);
        const ids = map.polygons[c];
        for (let k = 0; k < 3; k += 1) {
          const p = ids[k] * 3;
          pos.set([map.points[p], map.points[p + 1], map.points[p + 2]], c * 9 + k * 3);
          col.set([r, g, b], c * 9 + k * 3);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
      const object = new THREE.Mesh(geometry, material);
      object.name = `map:${map.title}`;
      this.mapsGroup.add(object);
      this.hiddenByMaps.add(map.title);
    }
    this.geometryGroup.children.forEach((o) => {
      o.visible = !this.hiddenByMaps.has(o.name);
    });
    return [min, max];
  }

  /** Display radiative paths parsed by parseVtkPolyData(). */
  setPaths(paths) {
    PlantViewer.clear(this.pathsGroup);
    if (!paths) return;
    const types = paths.cellData.find((c) => c.name === 'Radiative_path_type');
    const lut = paths.lookupTables[types?.table] ?? null;
    const positions = [];
    const colors = [];
    paths.lines.forEach((ids, l) => {
      let rgb = [1, 1, 1];
      if (types && lut) {
        const v = types.values[l];
        rgb = lut[Math.round(v * (lut.length - 1))]?.slice(0, 3) ?? rgb;
      }
      for (let k = 0; k + 1 < ids.length; k += 1) {
        for (const id of [ids[k], ids[k + 1]]) {
          positions.push(paths.points[3 * id], paths.points[3 * id + 1], paths.points[3 * id + 2]);
          colors.push(...rgb);
        }
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
    });
    this.pathsGroup.add(new THREE.LineSegments(geometry, material));
  }

  /** Camera parameters in the syntax of the solstice -r sub-options. */
  cameraForSolstice() {
    const f = (v) =>
      v
        .toArray()
        .map((x) => Number(x.toFixed(3)))
        .join(',');
    const hfov = 2 * Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect);
    const fov = Math.min(120, Math.max(30, (hfov * 180) / Math.PI));
    return {
      pos: f(this.camera.position),
      tgt: f(this.navigation === 'fly' ? this.sight() : this.orbit.target),
      up: f(this.camera.up),
      fov: Number(fov.toFixed(1)),
      aspect: this.camera.aspect,
    };
  }

  /**
   * A view of a receiver map in its plant: centred on the receiver, looking
   * at its side `side` ('front' or 'back') from above, far enough to show
   * most of the plant around it (the mirrors aiming at a tower receiver come
   * in the foreground). Returns { position, target } (THREE.Vector3).
   */
  mapView(map, side = 'front', fov = 40, aspect = 1.6) {
    const box = new THREE.Box3().setFromArray(map.points);
    const target = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length() || 1;
    const plane = mapPlane(map, side);
    const sceneSize = this.sceneSize ?? size * 10;
    const sceneCenter = this.sceneCenter ?? target;
    // Direction from the receiver to the camera: its normal on the chosen
    // side; for a curved receiver (no meaningful mean normal), towards the
    // centre of the plant.
    let dir = new THREE.Vector3(...plane.normal);
    if (plane.planarity < 0.5) {
      dir = sceneCenter.clone().sub(target).setZ(0);
      if (dir.lengthSq() < 1e-12) dir.set(-0.55, -0.85, 0);
      dir.normalize();
    }
    const horizontal = Math.hypot(dir.x, dir.y);
    if (horizontal < 0.3) {
      // Horizontal receiver: seen from the slanting default direction.
      dir.x += -0.55 * 0.6;
      dir.y += -0.85 * 0.6;
    } else {
      dir.z += 0.8; // from above, over the mirrors
    }
    dir.normalize();
    // Width shown: most of the plant, at least a few times the receiver.
    const shown = Math.max(3 * size, 0.8 * sceneSize);
    const hfov = 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * aspect);
    const distance = shown / 2 / Math.tan(hfov / 2);
    return { position: target.clone().addScaledVector(dir, distance), target, distance };
  }

  /**
   * JPEG data URLs of the plant framed on receiver maps (mapView), seen from
   * their side `side`: the receiver in solid yellow and outlined, the flux
   * colours, paths, sun arrow and axes left out, so that an image depends on
   * the map and the side only and is kept until the next geometry. Rendered
   * with the view's own renderer, resized once for all of them.
   */
  thumbnails(maps, { side = 'front', width = 320, height = 200 } = {}) {
    const key = `${side}:${width}x${height}`;
    const urls = maps.map((map) => this.thumbnailCache.get(map)?.get(key));
    const missing = maps.filter((_, i) => !urls[i]);
    if (!missing.length) return urls;
    const fov = 40;
    const hidden = [this.pathsGroup, this.sunGroup, this.axes, this.mapsGroup].filter(
      (o) => o.visible,
    );
    hidden.forEach((o) => {
      o.visible = false;
    });
    const previous = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setSize(width, height, false);
    try {
      for (const map of missing) {
        const view = this.mapView(map, side, fov, width / height);
        const camera = new THREE.PerspectiveCamera(
          fov,
          width / height,
          view.distance / 200,
          view.distance * 50,
        );
        camera.up.set(0, 0, 1);
        camera.position.copy(view.position);
        camera.lookAt(view.target);
        const marker = new THREE.Group();
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(map.points, 3));
        geometry.setIndex(map.polygons.flatMap((ids) => ids.slice(0, 3)));
        marker.add(
          new THREE.Mesh(
            geometry,
            new THREE.MeshBasicMaterial({ color: 0xffd34d, side: THREE.DoubleSide }),
          ),
          new THREE.Box3Helper(new THREE.Box3().setFromArray(map.points), 0xffd34d),
        );
        // The other receivers' own meshes, hidden while their maps are shown.
        const others = this.geometryGroup.children.filter(
          (o) => this.hiddenByMaps.has(o.name) && o.name !== map.title,
        );
        let url;
        this.scene.add(marker);
        others.forEach((o) => {
          o.visible = true;
        });
        try {
          this.renderer.render(this.scene, camera);
          url = this.renderer.domElement.toDataURL('image/jpeg', 0.85);
        } finally {
          // Even if rendering throws (#42): no marker left in the 3D view.
          others.forEach((o) => {
            o.visible = false;
          });
          this.scene.remove(marker);
          PlantViewer.clear(marker);
        }
        if (!this.thumbnailCache.has(map)) this.thumbnailCache.set(map, new Map());
        this.thumbnailCache.get(map).set(key, url);
      }
    } finally {
      hidden.forEach((o) => {
        o.visible = true;
      });
      this.renderer.setSize(previous.x, previous.y, false);
      if (this.visible) this.renderer.render(this.scene, this.camera);
    }
    return maps.map((map) => this.thumbnailCache.get(map).get(key));
  }

  /** Move the camera to the view of a receiver map (mapView). */
  focusMap(map, side = 'front') {
    const view = this.mapView(map, side, this.camera.fov, this.camera.aspect);
    this.place(view.position, view.target);
  }

  screenshot() {
    return this.renderer.domElement.toDataURL('image/png');
  }
}
