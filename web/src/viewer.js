// 3D view of a solar plant: geometry dumped by "solstice -g", receiver flux
// maps and sampled radiative paths. Z is up, as in Solstice.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MATERIAL_COLORS = {
  mirror: 0x9fc7e8,
  matte: 0xb8b2a7,
  dielectric: 0x88d0c8,
  thin_dielectric: 0x88d0c8,
  virtual: 0x6fdc8c,
  default: 0xb0b0b0,
};

// "inferno" colormap control points.
const INFERNO = [
  [0.0, [0.001, 0.0, 0.014]],
  [0.13, [0.122, 0.047, 0.282]],
  [0.25, [0.333, 0.059, 0.427]],
  [0.38, [0.533, 0.133, 0.416]],
  [0.5, [0.729, 0.212, 0.333]],
  [0.63, [0.89, 0.349, 0.2]],
  [0.75, [0.976, 0.549, 0.039]],
  [0.88, [0.976, 0.788, 0.196]],
  [1.0, [0.988, 1.0, 0.643]],
];

export function colormap(t) {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  for (let i = 1; i < INFERNO.length; i += 1) {
    const [x1, c1] = INFERNO[i];
    if (x <= x1) {
      const [x0, c0] = INFERNO[i - 1];
      const u = (x - x0) / (x1 - x0);
      return [0, 1, 2].map((k) => c0[k] + u * (c1[k] - c0[k]));
    }
  }
  return INFERNO[INFERNO.length - 1][1];
}

export function colormapCss(n = 16) {
  const stops = [];
  for (let i = 0; i <= n; i += 1) {
    const [r, g, b] = colormap(i / n).map((v) => Math.round(v * 255));
    stops.push(`rgb(${r},${g},${b}) ${(100 * i) / n}%`);
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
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
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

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

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = container;
      if (!w || !h) return;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(container);
    resize();

    const loop = () => {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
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
    const positions = mesh.vertices;
    for (const g of mesh.groups) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setIndex(g.faces);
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

  fit() {
    const box = new THREE.Box3().setFromObject(this.geometryGroup);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    this.controls.target.copy(center);
    const dir = new THREE.Vector3(-0.55, -0.85, 0.6).normalize();
    this.camera.position.copy(center).addScaledVector(dir, size * 0.9);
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
   * cell data array to display. Returns the [min, max] of the values.
   */
  setReceiverMaps(maps, field) {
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
        const [r, g, b] = colormap((data.values[c * data.components] - min) / range);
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
      tgt: f(this.controls.target),
      up: f(this.camera.up),
      fov: Number(fov.toFixed(1)),
      aspect: this.camera.aspect,
    };
  }

  screenshot() {
    return this.renderer.domElement.toDataURL('image/png');
  }
}
