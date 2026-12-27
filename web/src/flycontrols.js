// Fly through the scene: the camera turns on itself and moves, where
// OrbitControls keeps it around a point. Z up, the horizon level.
//   drag, one finger          look around (the scene follows the pointer)
//   wheel, pinch              forward and back, towards the pointer
//   right drag, two fingers   slide sideways, up and down
//   the pad (flypad.js)       move, up / down, with a finger looking around
//   W A S D or arrows, E / Q  move, up / down, with the focus; Shift: faster
// Speeds follow the distance to what is in sight: fast from afar, slow close
// to an object, never so slow that one could not go through it.
import * as THREE from 'three';

const PITCH_MAX = (89 * Math.PI) / 180;
/** Keys by place on the keyboard (event.code): [right, up, forward]. */
const KEYS = {
  KeyW: [0, 0, 1],
  ArrowUp: [0, 0, 1],
  KeyS: [0, 0, -1],
  ArrowDown: [0, 0, -1],
  KeyA: [-1, 0, 0],
  ArrowLeft: [-1, 0, 0],
  KeyD: [1, 0, 0],
  ArrowRight: [1, 0, 0],
  KeyE: [0, 1, 0],
  KeyQ: [0, -1, 0],
};

export class FlyControls {
  /**
   * `distanceAt(x, y)`: distance to what is drawn at a point of the view, in
   * normalized device coordinates, null for none.
   */
  constructor(camera, element, { distanceAt }) {
    this.camera = camera;
    this.element = element;
    this.distanceAt = distanceAt;
    this.enabled = true;
    /** Size of the scene (diagonal): bounds of the speeds. */
    this.size = 100;
    this.pointers = new Map();
    this.keys = new Set();
    this.fast = false;
    /** Moves of a pad: [right, up, forward], in -1..1 (flypad.js). */
    this.push = [0, 0, 0];
    this.measured = { time: -Infinity, distance: 0, cost: 0 };
    this.lastUpdate = 0;

    const on = (target, type, handler, options) =>
      target.addEventListener(type, (event) => this.enabled && handler(event), options);
    on(element, 'pointerdown', (e) => this.#down(e));
    on(element, 'pointermove', (e) => this.#move(e));
    // Released whatever the mode, which may change while a button is down.
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      element.addEventListener(type, (e) => this.pointers.delete(e.pointerId));
    }
    on(element, 'wheel', (e) => this.#wheel(e), { passive: false });
    on(element, 'contextmenu', (e) => e.preventDefault());
    on(element, 'keydown', (e) => this.#key(e));
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.fast = e.shiftKey;
    });
    element.addEventListener('blur', () => this.keys.clear());
  }

  /** Forget what is held down (another mode, another view). */
  release() {
    this.pointers.clear();
    this.keys.clear();
    this.measured.time = -Infinity;
  }

  /** Distance that sets the speeds, at a point of the view. */
  distance(x = 0, y = 0) {
    // It looks at every object: measured a few times a second at most, and for
    // a tenth of the time at most (large scene, slow device).
    const now = performance.now();
    if (now - this.measured.time > Math.max(200, 10 * this.measured.cost)) {
      const seen = this.distanceAt(x, y) ?? this.size / 3;
      const distance = Math.min(this.size, Math.max(this.size / 200, seen));
      const time = performance.now();
      this.measured = { time, distance, cost: time - now };
    }
    return this.measured.distance;
  }

  /** Turn by angles in radians: to the left, and up. */
  look(left, up) {
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    const pitch = Math.asin(THREE.MathUtils.clamp(direction.z, -1, 1));
    const heading = Math.atan2(direction.y, direction.x) + left;
    const next = THREE.MathUtils.clamp(pitch + up, -PITCH_MAX, PITCH_MAX);
    direction.set(
      Math.cos(next) * Math.cos(heading),
      Math.cos(next) * Math.sin(heading),
      Math.sin(next),
    );
    this.camera.lookAt(direction.add(this.camera.position));
    this.camera.updateMatrixWorld();
  }

  /** Move in the axes of the view, in scene units. */
  slide(right, up, forward) {
    const step = new THREE.Vector3(right, up, -forward);
    this.camera.position.add(step.applyQuaternion(this.camera.quaternion));
    this.camera.updateMatrixWorld();
  }

  /** Move by `length` towards a point of the view (negative: away from it). */
  towards(x, y, length) {
    const ray = new THREE.Vector3(x, y, 0.5).unproject(this.camera).sub(this.camera.position);
    this.camera.position.addScaledVector(ray.normalize(), length);
    this.camera.updateMatrixWorld();
  }

  /** Move with the keys or the pad held; to be called before each image. */
  update(now = performance.now()) {
    const seconds = Math.min(0.1, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    if (!this.enabled || (!this.keys.size && !this.push.some(Boolean))) return;
    const step = this.distance() * seconds * (this.fast ? 3 : 0.8);
    const move = this.push.map((v) => v * step);
    for (const code of this.keys) KEYS[code].forEach((v, i) => (move[i] += v * step));
    this.slide(...move);
  }

  /** A position in the page, in normalized device coordinates. */
  #ndc(clientX, clientY) {
    const { left, top, width, height } = this.element.getBoundingClientRect();
    return [((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2];
  }

  #down(event) {
    this.element.focus({ preventScroll: true });
    this.element.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      slide: event.button === 2 || event.button === 1,
    });
    this.measured.time = -Infinity;
  }

  #move(event) {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    const before = [...this.pointers.values()].map(({ x, y }) => ({ x, y }));
    const [dx, dy] = [event.clientX - pointer.x, event.clientY - pointer.y];
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const angle = (this.camera.fov * Math.PI) / 180 / this.element.clientHeight; // per pixel
    if (this.pointers.size === 1 && !pointer.slide) {
      this.look(dx * angle, dy * angle);
      return;
    }
    // Two fingers: their middle slides the view, their spread moves it.
    const after = [...this.pointers.values()];
    const fingers = Math.min(2, after.length);
    const middle = (list) =>
      list.slice(0, 2).reduce((m, p) => [m[0] + p.x / fingers, m[1] + p.y / fingers], [0, 0]);
    const [x0, y0] = middle(before);
    const [x1, y1] = middle(after);
    const distance = this.distance(...this.#ndc(x1, y1));
    const unit =
      (2 * distance * Math.tan((this.camera.fov * Math.PI) / 360)) / this.element.clientHeight;
    this.slide(-(x1 - x0) * unit, (y1 - y0) * unit, 0);
    if (fingers < 2) return;
    const spread = ([a, b]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    this.towards(...this.#ndc(x1, y1), distance * (1 - spread(before) / spread(after)));
  }

  #wheel(event) {
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
    // A trackpad pinch comes as a wheel with Ctrl, in small steps.
    const share = 1 - 0.95 ** (Math.min(300, Math.abs(pixels)) * (event.ctrlKey ? 0.1 : 0.02));
    const [x, y] = this.#ndc(event.clientX, event.clientY);
    this.towards(x, y, -Math.sign(pixels) * share * this.distance(x, y));
  }

  #key(event) {
    if (!KEYS[event.code] || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault(); // the arrows would scroll
    this.keys.add(event.code);
    this.fast = event.shiftKey;
  }
}
