// Unit tests of the results tables' data and CSV rows, on the output of the
// WebAssembly build (tests/fixtures).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSimulation } from '../src/parsers.js';
import { primaryFlux, receiverSides, resultRows } from '../src/results.js';

const [result] = parseSimulation(
  readFileSync(new URL('fixtures/simulation.txt', import.meta.url), 'utf8'),
);
const [receiver] = result.receivers;
const sidesOf = (r) => receiverSides(r).map((s) => `${s.receiver.name} ${s.side}`);

test('receiver sides: every valid one, and only those', () => {
  assert.deepEqual(sidesOf(result), ['tower.receiver front', 'tower.receiver back']);
  const backOnly = { ...receiver, front: { ...receiver.front, valid: false } };
  assert.deepEqual(sidesOf({ receivers: [backOnly] }), ['tower.receiver back']);
  assert.deepEqual(receiverSides({ receivers: [] }), []);
});

test('primaries table: the incoming flux first when the receivers absorb nothing', () => {
  assert.equal(primaryFlux(result), 'incomingFlux'); // a transparent target
  const back = { ...receiver.back, absorbedFlux: { E: 1, SE: 0 } };
  assert.equal(primaryFlux({ receivers: [{ ...receiver, back }] }), 'absorbedFlux');
  // Nothing at all, or a side that is not a receiver (-1): absorbed.
  const none = { E: 0, SE: 0 };
  const dark = { valid: true, incomingFlux: none, absorbedFlux: none };
  assert.equal(primaryFlux({ receivers: [{ front: dark, back: dark }] }), 'absorbedFlux');
  assert.equal(primaryFlux({ receivers: [] }), 'absorbedFlux');
});

test('CSV: what each side of a receiver gets from each primary', () => {
  const [header, ...rows] = resultRows(result);
  assert.deepEqual(header, ['section', 'name', 'side', 'quantity', 'E', 'SE', 'primary']);
  assert.ok(rows.every((row) => row.length === header.length));
  const incoming = (section, side) =>
    rows.filter((r) => r[0] === section && r[2] === side && r[3] === 'incomingFlux');

  // The mirrors light the back of this two-sided receiver, not its front.
  assert.deepEqual(incoming('receiver_x_primary', 'back').sort(), [
    [
      'receiver_x_primary',
      'tower.receiver',
      'back',
      'incomingFlux',
      6631.79,
      383.706,
      'H1.pivot.reflector',
    ],
    [
      'receiver_x_primary',
      'tower.receiver',
      'back',
      'incomingFlux',
      8158.23,
      434.071,
      'H2.pivot.reflector',
    ],
  ]);
  assert.deepEqual(
    incoming('receiver_x_primary', 'front').map((r) => r[4]),
    [0, 0],
  );

  // The primaries add up to the receiver, side by side.
  for (const side of ['front', 'back']) {
    const sum = incoming('receiver_x_primary', side).reduce((total, r) => total + r[4], 0);
    assert.ok(Math.abs(sum - incoming('receiver', side)[0][4]) < 0.1, side);
  }
});

test('CSV: no row for a side that is not a receiver', () => {
  const back = { ...receiver.back, valid: false };
  const rows = resultRows({ ...result, receivers: [{ ...receiver, back }] });
  assert.equal(rows.filter((r) => r[2] === 'back').length, 0);
  assert.ok(rows.some((r) => r[0] === 'receiver_x_primary' && r[2] === 'front'));
});
