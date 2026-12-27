import test from 'node:test';
import assert from 'node:assert/strict';
import { bindFlyPad, deflection } from '../src/flypad.js';

test('a stick pushes in the direction of the finger, 1 at most', () => {
  assert.deepEqual(deflection(3, -3, 50), [0, 0]); // dead zone
  const [right, forward] = deflection(0, -50, 50);
  assert.ok(Math.abs(right) < 1e-9 && Math.abs(forward - 1) < 1e-9);
  const [r, f] = deflection(300, 300, 50); // beyond the edge
  assert.ok(Math.abs(Math.hypot(r, f) - 1) < 1e-9 && r > 0 && f < 0);
  assert.ok(deflection(25, 0, 50)[0] < 0.5); // finer near the middle
});

test('the stick and the buttons are held by a finger each, and let go', () => {
  const element = () =>
    Object.assign(new EventTarget(), {
      style: {},
      setPointerCapture() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    });
  const pad = { stick: element(), knob: element(), up: element(), down: element() };
  const push = [0, 0, 0];
  const release = bindFlyPad(pad, push);
  const send = (target, type, pointerId, clientX = 50, clientY = 50) =>
    target.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY }));
  send(pad.stick, 'pointerdown', 1, 50, 0);
  send(pad.up, 'pointerdown', 2);
  assert.deepEqual(push.map(Math.round), [0, 1, 1]);
  send(pad.stick, 'pointermove', 9, 100, 50); // another finger
  assert.equal(Math.round(push[0]), 0);
  send(pad.stick, 'pointerup', 1);
  assert.deepEqual(push, [0, 1, 0]);
  send(pad.down, 'pointerdown', 3);
  assert.equal(push[1], 0);
  release();
  assert.deepEqual(push, [0, 0, 0]);
});
