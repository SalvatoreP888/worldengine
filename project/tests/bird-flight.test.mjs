import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIRD_LIMITS,
  airDensity,
  aeroCoefficients,
  createBirdFlight
} from '../src/bird-flight.mjs';

const G = BIRD_LIMITS.gravity;
const FLAT = Object.freeze({ surface: () => 0, seaLevel: 0 });

function makeBird(overrides = {}) {
  return createBirdFlight({
    direction: [0, 0, 1],
    forward: [1, 0, 0],
    altitude: 600,
    speed: 22,
    ...overrides
  });
}

function run(bird, seconds, input = {}, env = FLAT, dt = 1 / 120) {
  let last = null;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) last = bird.step(dt, input, env);
  return last;
}

function headingDelta(a, b) {
  let d = b - a;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

test('gravity pulls a stalled bird toward the planet and builds airspeed', () => {
  const bird = makeBird({ altitude: 1200, speed: 0 });
  const t = run(bird, 0.1);
  assert.ok(Math.abs(t.speed - G * 0.1) < 0.03, `speed=${t.speed}`);
  const drop = 1200 - t.altitude;
  assert.ok(Math.abs(drop - 0.5 * G * 0.01) < 0.01, `drop=${drop}`);
  assert.ok(t.verticalSpeed < -0.93, `verticalSpeed=${t.verticalSpeed}`);
  assert.ok(t.lift < 1, `lift=${t.lift}`);
  assert.ok(t.drag < 0.5, `drag=${t.drag}`);
  assert.ok(t.loadFactor < 0.03, `load=${t.loadFactor}`);
  assert.equal(t.thrust, 0);
  assert.equal(t.stalled, true);
  assert.equal(t.grounded, false);
  assert.equal(t.impactSpeed, 0);
  const later = run(bird, 0.9);
  assert.ok(later.speed > t.speed + 1 && later.verticalSpeed < -1.5, `later speed=${later.speed}`);
});

test('neutral trim settles into a stable glide trading height for speed', () => {
  const bird = makeBird({ altitude: 600, speed: 16 });
  const t = run(bird, 8);
  assert.equal(t.crashed, false);
  assert.equal(t.grounded, false);
  assert.equal(t.stalled, false);
  assert.equal(t.thrust, 0);
  assert.ok(t.altitude < 600 && t.altitude > 450, `altitude=${t.altitude}`);
  assert.ok(t.verticalSpeed < -0.3 && t.verticalSpeed > -5, `vario=${t.verticalSpeed}`);
  assert.ok(t.speed > 14 && t.speed < 32, `speed=${t.speed}`);
  assert.ok(t.glideRatio > 6, `L/D=${t.glideRatio}`);
  assert.ok(t.loadFactor > 0.86 && t.loadFactor < 1.15, `load=${t.loadFactor}`);
  assert.ok(Math.abs(t.lift - BIRD_LIMITS.mass * G * Math.cos(t.flightPathAngle)) < 2.5, `lift=${t.lift}`);
});

test('flapping adds thrust, accelerates flight and coasts back down when released', () => {
  const glide = makeBird({ altitude: 900, speed: 16 });
  const flapper = makeBird({ altitude: 900, speed: 16 });
  const tg = run(glide, 3, {});
  const tf = run(flapper, 3, { flap: 1 });
  assert.equal(tg.thrust, 0);
  assert.ok(tf.thrust > 4, `thrust=${tf.thrust}`);
  assert.ok(tf.speed > tg.speed + 4, `flap=${tf.speed} glide=${tg.speed}`);
  assert.ok(tf.flapPower > 0.9);
  assert.ok(tf.flapPhase > 10);
  const coast = run(flapper, 3, { flap: 0 });
  assert.ok(coast.thrust < 0.3, `coast thrust=${coast.thrust}`);
  assert.ok(coast.speed < tf.speed - 0.5, `coast=${coast.speed} vs peak=${tf.speed}`);
});

test('climbing with flapping gains real altitude', () => {
  const bird = makeBird({ altitude: 1000, speed: 20 });
  const t = run(bird, 3.5, { pitch: 1, flap: 1 });
  assert.equal(t.crashed, false);
  assert.ok(t.altitude > 1004, `altitude=${t.altitude}`);
  assert.ok(t.verticalSpeed > 0.3, `vario=${t.verticalSpeed}`);
  assert.ok(t.speed > 10, `speed=${t.speed}`);
  assert.ok(t.commandedFlightPathDeg > 10, `commanded path=${t.commandedFlightPathDeg}`);
  assert.ok(t.angleOfAttack > BIRD_LIMITS.alphaTrim * 0.5 && t.angleOfAttack < BIRD_LIMITS.alphaStall, `alpha=${t.angleOfAttack}`);
  assert.equal(t.stalled, false);
});

test('holding a climb without flapping bleeds speed until the wing stalls', () => {
  const bird = makeBird({ altitude: 800, speed: 20 });
  let sawClimb = false;
  let sawStall = false;
  let maxAltitude = 800;
  let last = null;
  for (let i = 0; i < 720; i++) {
    last = bird.step(1 / 120, { pitch: 1, flap: 0 }, FLAT);
    maxAltitude = Math.max(maxAltitude, last.altitude);
    if (last.verticalSpeed > 0.5) sawClimb = true;
    if (last.stalled) sawStall = true;
  }
  assert.equal(sawClimb, true, 'should climb briefly on excess speed');
  assert.equal(sawStall, true, 'should run out of lift when speed falls');
  assert.ok(maxAltitude > 800 + 3, `maxAltitude=${maxAltitude}`);
  assert.equal(last.stalled, true);
  assert.ok(last.verticalSpeed < 0, `vario=${last.verticalSpeed}`);
  assert.ok(last.speed < 12, `speed=${last.speed}`);
  assert.equal(last.crashed, false);
  const recovered = run(bird, 3, { pitch: -1, flap: 1 });
  assert.equal(recovered.stalled, false);
  assert.ok(recovered.speed > last.speed + 5, `recovered speed=${recovered.speed}`);
});

test('pulling up without speed stalls, then a dive with flapping recovers control', () => {
  const bird = makeBird({ altitude: 500, speed: 9 });
  let sawStall = false;
  let last = null;
  for (let i = 0; i < 240; i++) {
    last = bird.step(1 / 120, { pitch: 1 }, FLAT);
    if (last.stalled) sawStall = true;
  }
  assert.equal(sawStall, true);
  assert.equal(last.stalled, true);
  assert.ok(last.verticalSpeed < -0.5, `vario=${last.verticalSpeed}`);
  assert.ok(last.altitude < 500, `altitude=${last.altitude}`);
  assert.equal(last.crashed, false);
  const stalledSpeed = last.speed;
  const recovered = run(bird, 4, { pitch: -1, flap: 1 });
  assert.equal(recovered.stalled, false);
  assert.equal(recovered.crashed, false);
  assert.ok(recovered.speed > stalledSpeed + 3, `speed=${recovered.speed} from ${stalledSpeed}`);
  assert.ok(recovered.altitude > 400, `altitude=${recovered.altitude}`);
});

test('banking rolls into a real turning arc and auto-levels on release', () => {
  const bird = makeBird({ altitude: 800, speed: 22 });
  const start = bird.step(1 / 120, {}, FLAT);
  const right = run(bird, 2.5, { bank: 1 });
  assert.ok(right.bankDeg > 50 && right.bankDeg <= 61, `bank=${right.bankDeg}`);
  const dRight = headingDelta(start.headingDeg, right.headingDeg);
  assert.ok(dRight > 25 && dRight < 170, `right turn=${dRight}`);
  assert.ok(right.verticalSpeed < -0.5, `banked sink=${right.verticalSpeed}`);
  assert.ok(right.speed > 13, `speed=${right.speed}`);
  const level = run(bird, 2.5, { bank: 0 });
  assert.ok(Math.abs(level.bankDeg) < 3, `level bank=${level.bankDeg}`);
  assert.equal(level.crashed, false);

  const leftBird = makeBird({ altitude: 800, speed: 22 });
  const leftStart = leftBird.step(1 / 120, {}, FLAT);
  const left = run(leftBird, 1.5, { bank: -1 });
  assert.ok(left.bankDeg < -50 && left.bankDeg >= -61, `left bank=${left.bankDeg}`);
  const dLeft = headingDelta(leftStart.headingDeg, left.headingDeg);
  assert.ok(dLeft < -10 && dLeft > -170, `left turn=${dLeft}`);
});

test('diving and tucking trade height for speed, with tuck reducing drag', () => {
  const glide = makeBird({ altitude: 1200, speed: 18 });
  const dive = makeBird({ altitude: 1200, speed: 18 });
  const tuck = makeBird({ altitude: 1200, speed: 18 });
  const tg = run(glide, 2.5, {});
  const td = run(dive, 2.5, { pitch: -1 });
  const tt = run(tuck, 2.5, { pitch: -1, tuck: 1 });
  assert.ok(tt.tuckPower > 0.8);
  assert.ok(td.tuckPower < 0.05);
  assert.ok(tt.speed > td.speed + 0.3, `tuck=${tt.speed} dive=${td.speed}`);
  assert.ok(td.speed > tg.speed + 5, `dive=${td.speed} glide=${tg.speed}`);
  assert.ok(tt.speed > 18 * 1.4, `tucked speed=${tt.speed}`);
  assert.ok(tt.verticalSpeed < -4, `tuck vario=${tt.verticalSpeed}`);
  assert.ok(tt.altitude < 1200 - 25, `tuck altitude=${tt.altitude}`);
  assert.ok(tt.altitude < tg.altitude - 25);
  assert.ok(tt.drag < td.drag * 0.85, `drag tuck=${tt.drag} dive=${td.drag}`);
});

test('aerodynamic coefficients grow lift, stall past the critical angle and split drag', () => {
  const trim = aeroCoefficients(BIRD_LIMITS.alphaTrim);
  assert.ok(Math.abs(trim.cl - (BIRD_LIMITS.cl0 + BIRD_LIMITS.clAlpha * BIRD_LIMITS.alphaTrim)) < 1e-9);
  assert.equal(trim.stall, 0);
  const pre = aeroCoefficients(0.2);
  assert.ok(pre.cl > trim.cl && pre.stall === 0);
  const stalled = aeroCoefficients(BIRD_LIMITS.alphaStall + 0.12);
  assert.ok(stalled.stall > 0.9, `stall=${stalled.stall}`);
  assert.ok(stalled.cl < pre.cl * 0.85, `stalled cl=${stalled.cl} pre=${pre.cl}`);
  assert.ok(stalled.cd > trim.cd * 3, `stalled cd=${stalled.cd}`);
  const neg = aeroCoefficients(BIRD_LIMITS.alphaNegStall - 0.1);
  assert.ok(neg.cl < 0 && neg.stall > 0.5);

  const alpha = 0.125;
  const base = aeroCoefficients(alpha);
  const clLinear = BIRD_LIMITS.cl0 + BIRD_LIMITS.clAlpha * alpha;
  assert.ok(Math.abs(base.cdInduced - BIRD_LIMITS.inducedK * clLinear * clLinear) < 1e-9);
  assert.ok(Math.abs(base.cd - (BIRD_LIMITS.cd0 + base.cdInduced)) < 1e-9);
  assert.equal(base.cdStall, 0);
  const tucked = aeroCoefficients(alpha, { tuck: 1 });
  const braked = aeroCoefficients(alpha, { brake: 1 });
  assert.ok(tucked.cd < base.cd * 0.85 && tucked.areaScale < 1);
  assert.ok(braked.cd > base.cd * 2 && braked.areaScale > 1);
  assert.ok(base.cd > 0 && base.cl > 0);
});

test('air thins with altitude and cuts lift at high elevation', () => {
  assert.equal(airDensity(0), BIRD_LIMITS.rho0);
  assert.ok(Math.abs(airDensity(8500) - BIRD_LIMITS.rho0 * Math.exp(-1)) < 1e-9);
  assert.ok(airDensity(8000) < airDensity(0) * 0.45);
  // Same slow speed, same trim demand: thin air needs a much higher angle of attack,
  // runs out of lift past the stall angle and flags a stall instead of holding level.
  const low = makeBird({ altitude: 200, speed: 12 });
  const high = makeBird({ altitude: 8500, speed: 12 });
  const tl = low.step(0.05, {}, FLAT);
  const th = high.step(0.05, {}, FLAT);
  assert.ok(th.airDensity < tl.airDensity * 0.45);
  assert.ok(th.angleOfAttack > tl.angleOfAttack + 0.08, `alpha low=${tl.angleOfAttack} high=${th.angleOfAttack}`);
  assert.ok(th.lift < tl.lift * 0.85, `low lift=${tl.lift} high lift=${th.lift}`);
  assert.equal(th.stalled, true);
  assert.equal(tl.stalled, false);
});

test('terrain contact snaps to clearance, records a crash and never tunnels', () => {
  let calls = 0;
  let allUnit = true;
  const env = {
    surface: dir => {
      calls++;
      const len = Math.hypot(dir[0], dir[1], dir[2]);
      if (Math.abs(len - 1) > 1e-6) allUnit = false;
      return 100;
    }
  };
  const bird = makeBird({ altitude: 45, speed: 60, surface: env.surface });
  let firstContact = null;
  for (let i = 0; i < 480 && !firstContact; i++) {
    const t = bird.step(1 / 120, { pitch: -1, tuck: 1 }, env);
    if (t.grounded || t.crashed) firstContact = t;
  }
  assert.ok(firstContact, 'bird should hit the ground');
  assert.equal(firstContact.crashed, true);
  assert.equal(firstContact.grounded, true);
  assert.ok(firstContact.impactSpeed > 5, `impact=${firstContact.impactSpeed}`);
  assert.ok(firstContact.contactCount >= 1);
  assert.ok(firstContact.altitude >= BIRD_LIMITS.minClearance - 1e-6, `agl=${firstContact.altitude}`);
  assert.ok(allUnit);
  // Keep stepping for a second: it must remain outside the surface, finite and flagged.
  let t = firstContact;
  for (let i = 0; i < 120; i++) {
    t = bird.step(1 / 120, { pitch: -1, tuck: 1 }, env);
    assert.ok(Number.isFinite(t.altitude) && t.altitude >= BIRD_LIMITS.minClearance - 1e-6);
    assert.ok(t.radius >= 100000 + 100 + BIRD_LIMITS.minClearance - 1e-4);
  }
  assert.equal(t.crashed, true);
  assert.ok(t.contactCount >= firstContact.contactCount);
  assert.ok(calls > 100);
});

test('invalid input or a failing terrain callback leaves the flight state untouched', () => {
  const bird = makeBird({ altitude: 700, speed: 22 });
  run(bird, 0.5, { bank: 0.4 });
  const before = JSON.stringify(bird.telemetry());
  assert.throws(() => bird.step(-0.1, {}, FLAT), RangeError);
  assert.throws(() => bird.step(0.1, { pitch: NaN }, FLAT), TypeError);
  assert.throws(() => bird.step(0.1, { bank: 'right' }, FLAT), TypeError);
  assert.throws(() => bird.step(0.1, {}, {}), TypeError);
  const badEnv = { surface: () => { throw new Error('terrain offline'); } };
  assert.throws(() => bird.step(0.1, { bank: 1 }, badEnv), /terrain offline/);
  const after = JSON.stringify(bird.telemetry());
  assert.equal(after, before);
  const frozen = Object.freeze({ pitch: 0.2, bank: -0.3, flap: true });
  const t = bird.step(0.1, frozen, FLAT);
  assert.ok(Number.isFinite(t.speed));
  assert.equal(t.controls.pitch, 0.2);
  assert.equal(t.controls.bank, -0.3);
  assert.equal(t.controls.flap, 1);
});

test('flight is deterministic, frame-rate consistent and orientation stays orthonormal at the poles', () => {
  const pattern = i => [
    { pitch: 0.4, bank: 0.5 },
    { pitch: 0.1, bank: 0.2, tuck: 1 },
    { pitch: -0.6, bank: -0.8, flap: 1 },
    { pitch: 0.8, bank: 0, flap: 1, brake: 1 },
    { pitch: 0, bank: -1 }
  ][i % 5];
  const a = makeBird({ altitude: 1500, speed: 24 });
  const b = makeBird({ altitude: 1500, speed: 24 });
  for (let i = 0; i < 50; i++) {
    a.step(0.1, pattern(i), FLAT);
    b.step(0.1, pattern(i), FLAT);
  }
  const ta = a.telemetry();
  const tb = b.telemetry();
  assert.deepEqual(ta, tb);
  for (const v of [ta.orientation.left, ta.orientation.up, ta.orientation.forward]) {
    assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
  }
  const { left, up, forward, quaternion } = ta.orientation;
  assert.ok(Math.abs(left[0] * up[0] + left[1] * up[1] + left[2] * up[2]) < 1e-9);
  assert.ok(Math.abs(left[0] * forward[0] + left[1] * forward[1] + left[2] * forward[2]) < 1e-9);
  const cx = left[1] * up[2] - left[2] * up[1];
  const cy = left[2] * up[0] - left[0] * up[2];
  const cz = left[0] * up[1] - left[1] * up[0];
  assert.ok(Math.abs(cx - forward[0]) < 1e-9 && Math.abs(cy - forward[1]) < 1e-9 && Math.abs(cz - forward[2]) < 1e-9);
  assert.ok(Math.abs(Math.hypot(...quaternion) - 1) < 1e-9);

  const fast = makeBird({ altitude: 1500, speed: 24 });
  const slow = makeBird({ altitude: 1500, speed: 24 });
  for (let i = 0; i < 20; i++) fast.step(1 / 60, pattern(i), FLAT);
  for (let i = 0; i < 40; i++) slow.step(1 / 120, pattern(i >> 1), FLAT);
  const tf = fast.telemetry(), ts = slow.telemetry();
  assert.ok(Math.abs(tf.speed - ts.speed) < 0.05, `speed ${tf.speed} vs ${ts.speed}`);
  assert.ok(Math.abs(tf.altitude - ts.altitude) < 0.2, `alt ${tf.altitude} vs ${ts.altitude}`);

  const pole = createBirdFlight({ direction: [0, 1, 0], altitude: 900, speed: 0 });
  let tp = null;
  for (let i = 0; i < 360; i++) tp = pole.step(1 / 120, { bank: 0.8, pitch: 0.3, flap: 1 }, FLAT);
  const json = JSON.stringify(tp, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? '__bad__' : v));
  assert.ok(!json.includes('__bad__'), 'all numbers must be finite at the pole');
  assert.ok(Math.abs(Math.hypot(...tp.orientation.quaternion) - 1) < 1e-9);
  assert.ok(tp.headingDeg >= 0 && tp.headingDeg < 360);
});

test('reset relaunches cleanly after a crash', () => {
  const bird = makeBird({ altitude: 30, speed: 40 });
  let t = bird.step(1 / 120, { pitch: -1 }, { surface: () => 0 });
  for (let i = 0; i < 600 && !t.grounded; i++) t = bird.step(1 / 120, { pitch: -1 }, FLAT);
  assert.equal(t.grounded, true);
  bird.reset({ direction: [0, 0, 1], forward: [-1, 0, 0], altitude: 500, speed: 24 });
  const r = bird.telemetry();
  assert.equal(r.crashed, false);
  assert.equal(r.grounded, false);
  assert.equal(r.contactCount, 0);
  assert.ok(Math.abs(r.altitude - 500) < 1e-6, `altitude=${r.altitude}`);
  assert.ok(Math.abs(r.speed - 24) < 1e-6);
  assert.equal(r.bank, 0);
  assert.ok(Math.abs(r.velocity[0] + 24) < 1e-6, 'spawns along the requested forward vector');
});
