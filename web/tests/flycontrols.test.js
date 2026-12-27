import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

globalThis.window ??= new EventTarget();
const { FlyControls } = await import('../src/flycontrols.js');

/** Controls on a view of 100 × 100 px, at the origin, looking along +Y. */
function setup({ distance = 10 } = {}) {
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 1000);
  camera.up.set(0, 0, 1);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const element = Object.assign(new EventTarget(), {
    clientHeight: 100,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    focus() {},
    setPointerCapture() {},
  });
  const controls = new FlyControls(camera, element, { distanceAt: () => distance });
  const send = (type, props, target = element) => {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    target.dispatchEvent(event);
    return event;
  };
  const pointer = (type, pointerId, clientX, clientY, button = 0) =>
    send(type, { pointerId, clientX, clientY, button });
  const heading = () => camera.getWorldDirection(new THREE.Vector3());
  return { camera, controls, send, pointer, heading };
}

const near = (vector, expected) =>
  vector.toArray().forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-6, vector.toArray()));

test('a drag looks around without moving, the horizon level', () => {
  const { camera, pointer, heading } = setup();
  pointer('pointerdown', 1, 50, 50);
  pointer('pointermove', 1, 100, 50); // half of 90°, the scene goes right
  near(heading(), [-Math.SQRT1_2, Math.SQRT1_2, 0]);
  pointer('pointermove', 1, 100, 1000); // up, never past the zenith
  assert.ok(heading().z > 0.99 && heading().z < 1);
  near(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).setX(0).setY(0), [0, 0, 0]);
  near(camera.position, [0, 0, 0]);
  pointer('pointerup', 1, 100, 1000);
  const before = heading();
  pointer('pointermove', 1, 0, 0);
  near(heading(), before.toArray());
});

test('the wheel goes towards the pointer, by a share of the distance', () => {
  const { camera, send, heading } = setup();
  assert.equal(send('wheel', { deltaY: -100, clientX: 50, clientY: 50 }).defaultPrevented, true);
  near(camera.position, [0, 10 * (1 - 0.95 ** 2), 0]);
  near(heading(), [0, 1, 0]);
  camera.position.set(0, 0, 0);
  camera.updateMatrixWorld();
  send('wheel', { deltaY: 100, clientX: 100, clientY: 50 }); // back, from the right edge (45°)
  assert.ok(camera.position.x < 0 && Math.abs(camera.position.x - camera.position.y) < 1e-6);
});

test('two fingers slide the view and move it', () => {
  const { camera, pointer } = setup();
  pointer('pointerdown', 1, 40, 50);
  pointer('pointerdown', 2, 60, 50);
  pointer('pointermove', 1, 30, 50);
  pointer('pointermove', 2, 70, 50); // spread twice as wide, same middle
  assert.ok(Math.abs(camera.position.x) < 0.5 && camera.position.y > 4, camera.position.toArray());
  const { y } = camera.position;
  pointer('pointermove', 1, 30, 60);
  pointer('pointermove', 2, 70, 60); // down: the view goes up
  assert.ok(camera.position.z > 1.5);
  assert.ok(Math.abs(camera.position.y - y) < 0.5);
});

test('the right button slides the point under it with the pointer', () => {
  const { camera, pointer } = setup();
  pointer('pointerdown', 1, 50, 50, 2);
  pointer('pointermove', 1, 60, 50); // 10 px of 100, 20 m seen at 10 m
  near(camera.position, [-2, 0, 0]);
});

test('keys move while they are held, faster with Shift, not with Ctrl', () => {
  const { camera, controls, send } = setup();
  controls.update(1000);
  send('keydown', { code: 'KeyW' });
  controls.update(1100);
  near(camera.position, [0, 0.8, 0]);
  send('keydown', { code: 'KeyE', shiftKey: true });
  controls.update(1200);
  near(camera.position, [0, 3.8, 3]);
  send('keyup', { code: 'KeyW' }, window);
  send('keyup', { code: 'KeyE' }, window);
  controls.update(1300);
  assert.equal(send('keydown', { code: 'KeyS', ctrlKey: true }).defaultPrevented, false);
  controls.update(1400);
  near(camera.position, [0, 3.8, 3]);
});

test('a pad moves in proportion of its push', () => {
  const { camera, controls } = setup();
  controls.update(1000);
  controls.push[2] = 0.5;
  controls.update(1100);
  near(camera.position, [0, 0.4, 0]);
});

test('an obstacle does not stop the way through, and nothing moves once off', () => {
  const { camera, controls, send } = setup({ distance: 0.001 });
  send('wheel', { deltaY: -100, clientX: 50, clientY: 50 });
  assert.ok(camera.position.y > 0.04); // a share of 1/200 of the scene
  const before = camera.position.toArray();
  controls.enabled = false;
  send('wheel', { deltaY: -100, clientX: 50, clientY: 50 });
  near(camera.position, before);
});
