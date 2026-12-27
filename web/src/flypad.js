// Pad of the fly mode on touch screens: a stick to move (forward, back,
// sideways) and two buttons (up, down), as well as the finger that looks
// around on the view itself: both thumbs at once.

/** Part of the stick's travel, around its middle, without effect. */
const DEAD_ZONE = 0.12;

/**
 * Deflection of a stick for a finger at (dx, dy) px from its middle, y down:
 * [right, forward], of length 1 at most; finer near the middle (squared).
 */
export function deflection(dx, dy, radius) {
  const length = Math.hypot(dx, dy) / radius;
  if (length < DEAD_ZONE) return [0, 0];
  const strength = ((Math.min(1, length) - DEAD_ZONE) / (1 - DEAD_ZONE)) ** 2;
  return [(dx / radius / length) * strength, (-dy / radius / length) * strength];
}

/**
 * Bind the pad's elements to `push`, [right, up, forward] in -1..1, that the
 * controls read at each image. Returns a function that lets everything go.
 */
export function bindFlyPad({ stick, knob, up, down }, push) {
  const held = new Map(); // element -> pointerId
  const lift = () => (push[1] = Number(held.has(up)) - Number(held.has(down)));
  const centre = () => {
    push[0] = push[2] = 0;
    knob.style.transform = '';
  };
  const hold = (element, onHold, onRelease) => {
    element.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (held.has(element)) return;
      element.setPointerCapture(event.pointerId);
      held.set(element, event.pointerId);
      onHold(event);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      element.addEventListener(type, (event) => {
        if (held.get(element) !== event.pointerId) return;
        held.delete(element);
        onRelease();
      });
    }
    element.addEventListener('contextmenu', (event) => event.preventDefault()); // long press
  };
  const steer = (event) => {
    const { left, top, width, height } = stick.getBoundingClientRect();
    const [dx, dy] = [event.clientX - left - width / 2, event.clientY - top - height / 2];
    const radius = width / 2;
    [push[0], push[2]] = deflection(dx, dy, radius);
    const shown = Math.min(1, radius / (Math.hypot(dx, dy) || 1)) * 0.6;
    knob.style.transform = `translate(${dx * shown}px, ${dy * shown}px)`;
  };
  hold(stick, steer, centre);
  stick.addEventListener('pointermove', (event) => {
    if (held.get(stick) === event.pointerId) steer(event);
  });
  hold(up, lift, lift);
  hold(down, lift, lift);
  return () => {
    held.clear();
    centre();
    lift();
  };
}
