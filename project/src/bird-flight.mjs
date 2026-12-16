// Pure, deterministic bird-flight physics for Living Planet (no Three.js, DOM or storage).
//
// A ~3.6 kg raptor is integrated in planet-centred SI units (metres, seconds, newtons):
//   gravity  -> always toward the planet centre (9.81 m/s²)
//   lift     -> ½ρV²·S·CL(α), perpendicular to velocity and rolled by bank
//   drag     -> ½ρV²·S·(CD0 + k·CL² + stall drag), opposite velocity
//   thrust   -> flapping thrust along velocity, fading toward top speed
//   air      -> ρ = 1.225·exp(−elevationAboveSea / 8500)
//
// The player controls trim angle of attack (pitch), bank (roll), flapping, a low-drag
// wing tuck and an air brake. Semi-implicit Euler subtsteps are capped at 1/120 s so the
// result is stable and deterministic for the same dt/input/surface sequence.
import { RADIUS } from './core.mjs';

export const BIRD_LIMITS = Object.freeze({
  radius: RADIUS,
  gravity: 9.81,
  rho0: 1.225,
  scaleHeight: 8500,
  mass: 3.6,
  wingArea: 0.62,
  cl0: 0.06,
  clAlpha: 4.2,
  cd0: 0.032,
  inducedK: 0.047,
  glideGamma: -0.1,
  pitchUpGamma: 0.24,
  pitchDownGamma: 0.55,
  flapClimbGamma: 0.1,
  tuckGamma: -0.06,
  brakeGamma: 0.025,
  gammaTau: 0.42,
  normalAccelLimit: 24,
  maxLoadFactor: 3.5,
  maxNegLoadFactor: 0.8,
  alphaTrim: 0.075,
  alphaStall: 0.235,
  alphaNegStall: -0.22,
  alphaSlack: 0.045,
  stallSpan: 0.12,
  stallDrop: 0.55,
  stallDrag: 1.35,
  maxThrust: 10.5,
  thrustSpeed: 58,
  flapLift: 0.12,
  flapHz: 3.2,
  maxBank: 1.0471975511965976,
  rollRate: 2.8,
  levelRate: 1.9,
  pitchRate: 2.4,
  tuckDrag: 0.55,
  tuckArea: 0.88,
  tuckThrust: 0.7,
  brakeDrag: 2.8,
  brakeArea: 1.08,
  maxSpeed: 92,
  maxElevation: 20000,
  minClearance: 1.2,
  crashImpact: 2.5,
  defaultAltitude: 220,
  defaultSpeed: 26,
  maxSubstep: 1 / 120,
  maxDt: 0.25
});

const TAU = Math.PI * 2;
const RAD_TO_DEG = 180 / Math.PI;

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

const stepToward = (current, target, maxDelta) => {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
};

export function airDensity(elevationAboveSea) {
  if (typeof elevationAboveSea !== 'number' || !Number.isFinite(elevationAboveSea)) {
    throw new TypeError('elevationAboveSea must be a finite number');
  }
  return BIRD_LIMITS.rho0 * Math.exp(-Math.max(0, elevationAboveSea) / BIRD_LIMITS.scaleHeight);
}

// Aerodynamic coefficients for an angle of attack (radians). Positive alpha lifts toward
// the bird's back, negative alpha pushes toward the belly. Past the critical angle lift
// collapses smoothly and separated-flow drag grows; the pre-stall linear lift still drives
// induced drag. Tuck reduces parasitic drag and wing area; brake multiplies drag and area.
export function aeroCoefficients(alpha, options = {}) {
  if (typeof alpha !== 'number' || !Number.isFinite(alpha)) throw new TypeError('alpha must be a finite number');
  const L = BIRD_LIMITS;
  const read = (name) => {
    const raw = options ? options[name] : 0;
    if (raw === undefined) return 0;
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) throw new TypeError(`aero option ${name} must be finite`);
    return clamp(raw, 0, 1);
  };
  const tuck = read('tuck');
  const brake = read('brake');
  const stallPos = alpha > L.alphaStall ? clamp((alpha - L.alphaStall) / L.stallSpan, 0, 1) : 0;
  const stallNeg = alpha < L.alphaNegStall ? clamp((L.alphaNegStall - alpha) / L.stallSpan, 0, 1) : 0;
  const stall = Math.max(stallPos, stallNeg);
  const clLinear = L.cl0 + L.clAlpha * alpha;
  const cl = clLinear * (1 - L.stallDrop * stall);
  const cdInduced = L.inducedK * clLinear * clLinear;
  const cdStall = L.stallDrag * stall * stall;
  const dragScale = (1 - (1 - L.tuckDrag) * tuck) * (1 + (L.brakeDrag - 1) * brake);
  const areaScale = (1 - (1 - L.tuckArea) * tuck) * (1 + (L.brakeArea - 1) * brake);
  const cd0 = L.cd0 * dragScale;
  return { cl, cd: cd0 + cdInduced + cdStall, cd0, cdInduced, cdStall, stall, areaScale, dragScale };
}

function readVector(value, label, fallback = null) {
  if (value === undefined || value === null) {
    if (fallback) return { ...fallback };
    throw new TypeError(`${label} must be a [x, y, z] vector`);
  }
  if (!Array.isArray(value) || value.length !== 3) throw new TypeError(`${label} must be a [x, y, z] vector`);
  const [x, y, z] = value;
  if (![x, y, z].every(Number.isFinite)) throw new TypeError(`${label} must contain finite numbers`);
  const length = Math.hypot(x, y, z);
  if (length < 1e-9) throw new TypeError(`${label} must be non-zero`);
  return { x: x / length, y: y / length, z: z / length };
}

function defaultTangent(dir) {
  // Eastward tangent (x = +1 on the equator at +Z); deterministic at every direction.
  const ref = Math.abs(dir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  let x = ref.y * dir.z - ref.z * dir.y;
  let y = ref.z * dir.x - ref.x * dir.z;
  let z = ref.x * dir.y - ref.y * dir.x;
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
}

function tangentForward(dir, raw) {
  if (raw === undefined || raw === null) return defaultTangent(dir);
  const f = readVector(raw, 'forward');
  const d = f.x * dir.x + f.y * dir.y + f.z * dir.z;
  let x = f.x - dir.x * d, y = f.y - dir.y * d, z = f.z - dir.z * d;
  const l = Math.hypot(x, y, z);
  if (l < 1e-6) return defaultTangent(dir);
  return { x: x / l, y: y / l, z: z / l };
}

function readSurfaceFunction(environment, allowFunction = true) {
  if (allowFunction && typeof environment === 'function') return environment;
  if (!environment || typeof environment !== 'object') {
    throw new TypeError('environment with a surface(direction) function is required');
  }
  if (typeof environment.surface !== 'function') throw new TypeError('environment.surface must be a function');
  return environment.surface;
}

function surfaceValue(surfaceFn, dirArray) {
  const raw = surfaceFn(dirArray);
  const value = typeof raw === 'number' ? raw : raw && typeof raw === 'object' ? raw.surface : NaN;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError('surface(direction) must return a finite elevation number');
  }
  return value;
}

function parseInput(input) {
  if (input === undefined || input === null) input = {};
  if (typeof input !== 'object') throw new TypeError('input must be an object');
  const num = (name, lo, hi) => {
    const raw = input[name];
    if (raw === undefined) return 0;
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      throw new TypeError(`input.${name} must be a finite number`);
    }
    return clamp(raw, lo, hi);
  };
  return {
    pitch: num('pitch', -1, 1),
    bank: num('bank', -1, 1),
    flap: num('flap', 0, 1),
    tuck: num('tuck', 0, 1),
    brake: num('brake', 0, 1)
  };
}

function computeFrame(p, v, fallback) {
  const r = Math.hypot(p.x, p.y, p.z);
  const radial = { x: p.x / r, y: p.y / r, z: p.z / r };
  const speed = Math.hypot(v.x, v.y, v.z);
  let f;
  if (speed > 1e-4) f = { x: v.x / speed, y: v.y / speed, z: v.z / speed };
  else f = { x: fallback.x, y: fallback.y, z: fallback.z };
  let dot = radial.x * f.x + radial.y * f.y + radial.z * f.z;
  let ux = radial.x - f.x * dot, uy = radial.y - f.y * dot, uz = radial.z - f.z * dot;
  let ul = Math.hypot(ux, uy, uz);
  if (ul < 1e-4) {
    const ref = Math.abs(f.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    dot = ref.x * f.x + ref.y * f.y + ref.z * f.z;
    ux = ref.x - f.x * dot; uy = ref.y - f.y * dot; uz = ref.z - f.z * dot;
    ul = Math.hypot(ux, uy, uz) || 1;
  }
  const up0 = { x: ux / ul, y: uy / ul, z: uz / ul };
  // right = forward × up0 (physical right; +X when facing +Z with up0=+Y? right = -X then)
  let rx = f.y * up0.z - f.z * up0.y;
  let ry = f.z * up0.x - f.x * up0.z;
  let rz = f.x * up0.y - f.y * up0.x;
  const rl = Math.hypot(rx, ry, rz) || 1;
  const right = { x: rx / rl, y: ry / rl, z: rz / rl };
  return { r, radial, speed, f, up0, right };
}

// Stability-augmented bird trim. The pilot commands a flight-path angle with pitch
// (glide by default, flap raises the trim slightly, climb/dive override it). A natural
// lift-trim loop then chooses the angle of attack needed to track that path through the
// real lift curve; when the required CL exceeds the wing's critical angle the wing stalls
// and loses lift. Lift still obeys ½ρV²SCL, gravity still curves the path, and banked lift
// still carries the 1/cosφ load factor (so hard turns cost induced drag and speed).
function flightPathCommand(state, limits) {
  const p = state.pitchInput;
  const raw = limits.glideGamma
    + (p >= 0 ? p * limits.pitchUpGamma : p * limits.pitchDownGamma)
    + state.flapPower * limits.flapClimbGamma
    + state.tuckPower * limits.tuckGamma
    + state.brakePower * limits.brakeGamma;
  return clamp(raw, -1.15, 0.75);
}

function loadModel(state, limits, seaLevel, speed, elevationAboveSea, frame) {
  const rho = airDensity(elevationAboveSea);
  const q = 0.5 * rho * speed * speed;
  const weight = limits.mass * limits.gravity;
  const gamma = Math.asin(clamp(frame.f.x * frame.radial.x + frame.f.y * frame.radial.y + frame.f.z * frame.radial.z, -1, 1));
  const gammaCmd = flightPathCommand(state, limits);
  const normalAccel = clamp(speed * (gammaCmd - gamma) / limits.gammaTau, -limits.normalAccelLimit, limits.normalAccelLimit);
  const cosBank = Math.max(0.35, Math.cos(state.bank));
  const liftRequest = limits.mass * (limits.gravity * Math.cos(gamma) + normalAccel) / cosBank;
  const liftTarget = clamp(liftRequest, -limits.maxNegLoadFactor * weight, limits.maxLoadFactor * weight);

  const areaProbe = aeroCoefficients(0, { tuck: state.tuckPower, brake: state.brakePower });
  const areaScale = areaProbe.areaScale;
  const flapFactor = 1 + limits.flapLift * state.flapPower;
  const qSA = Math.max(1e-6, q * limits.wingArea * areaScale * flapFactor);
  const clRequest = liftTarget / qSA;
  // Solve the lift curve for the angle of attack that produces the requested CL, then
  // bound it just past the critical angles so the stall branch collapses lift and adds drag.
  const alphaRequest = (clRequest - limits.cl0) / limits.clAlpha;
  const alpha = clamp(alphaRequest, limits.alphaNegStall - limits.alphaSlack, limits.alphaStall + limits.alphaSlack);
  const coeff = aeroCoefficients(alpha, { tuck: state.tuckPower, brake: state.brakePower });
  const lift = q * limits.wingArea * areaScale * coeff.cl * flapFactor;
  let drag = q * limits.wingArea * areaScale * coeff.cd;
  const soft = limits.maxSpeed * 0.9;
  if (speed > soft) drag += 0.5 * rho * limits.wingArea * 0.8 * (speed - soft) * (speed - soft);
  const thrust = limits.maxThrust * state.flapPower
    * Math.max(0, 1 - (speed / limits.thrustSpeed) ** 2)
    * (1 - (1 - limits.tuckThrust) * state.tuckPower)
    * (1 - 0.2 * state.brakePower);
  const clMax = limits.cl0 + limits.clAlpha * limits.alphaStall;
  const stallSpeed = Math.sqrt((2 * weight) / Math.max(1e-9, rho * limits.wingArea * clMax));
  return { alpha, coeff, rho, q, lift, drag, thrust, clMax, stallSpeed, gammaCmd };
}

function basisQuaternion(left, up, forward) {
  // Rotation matrix columns: X = left, Y = dorsal up, Z = body forward (+Z asset convention).
  const m00 = left.x, m01 = up.x, m02 = forward.x;
  const m10 = left.y, m11 = up.y, m12 = forward.y;
  const m20 = left.z, m21 = up.z, m22 = forward.z;
  const trace = m00 + m11 + m22;
  let x, y, z, w;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
  }
  const n = Math.hypot(x, y, z, w) || 1;
  return [x / n, y / n, z / n, w / n];
}

function orientationFor(frame, alpha, bank) {
  const { f, up0, right } = frame;
  // Visual body pitch: nose sits a little above the flight path at positive AoA.
  const av = clamp(alpha * 0.8, -0.38, 0.38);
  const ca = Math.cos(av), sa = Math.sin(av);
  const bodyF = { x: f.x * ca + up0.x * sa, y: f.y * ca + up0.y * sa, z: f.z * ca + up0.z * sa };
  const bodyUp0 = { x: up0.x * ca - f.x * sa, y: up0.y * ca - f.y * sa, z: up0.z * ca - f.z * sa };
  const cb = Math.cos(bank), sb = Math.sin(bank);
  // Bank right (+) tilts the back toward the bird's physical right.
  const bodyUp = {
    x: bodyUp0.x * cb + right.x * sb,
    y: bodyUp0.y * cb + right.y * sb,
    z: bodyUp0.z * cb + right.z * sb
  };
  let lx = bodyUp.y * bodyF.z - bodyUp.z * bodyF.y;
  let ly = bodyUp.z * bodyF.x - bodyUp.x * bodyF.z;
  let lz = bodyUp.x * bodyF.y - bodyUp.y * bodyF.x;
  const ll = Math.hypot(lx, ly, lz) || 1;
  const left = { x: lx / ll, y: ly / ll, z: lz / ll };
  // Re-orthogonalise dorsal up = forward × left.
  const up = {
    x: bodyF.y * left.z - bodyF.z * left.y,
    y: bodyF.z * left.x - bodyF.x * left.z,
    z: bodyF.x * left.y - bodyF.y * left.x
  };
  return {
    left: [left.x, left.y, left.z],
    up: [up.x, up.y, up.z],
    forward: [bodyF.x, bodyF.y, bodyF.z],
    quaternion: basisQuaternion(left, up, bodyF),
    flightForward: [f.x, f.y, f.z],
    radialUp: [frame.radial.x, frame.radial.y, frame.radial.z]
  };
}

function headingDegrees(f, radial) {
  // Global +Y is the north pole. At the exact poles fall back to 0°.
  const d = radial.y;
  let nx = -radial.x * d, ny = 1 - radial.y * d, nz = -radial.z * d;
  const nl = Math.hypot(nx, ny, nz);
  if (nl < 1e-6) return 0;
  nx /= nl; ny /= nl; nz /= nl;
  const ex = ny * radial.z - nz * radial.y;
  const ey = nz * radial.x - nx * radial.z;
  const ez = nx * radial.y - ny * radial.x;
  const north = f.x * nx + f.y * ny + f.z * nz;
  const east = f.x * ex + f.y * ey + f.z * ez;
  let deg = Math.atan2(east, north) * RAD_TO_DEG;
  deg %= 360;
  if (deg < 0) deg += 360;
  return deg;
}

function buildTelemetry(state, limits, seaLevel) {
  const frame = computeFrame(state.p, state.v, state.fallback);
  const { r, radial, speed } = frame;
  const elevationAboveSea = r - RADIUS - seaLevel;
  const loads = loadModel(state, limits, seaLevel, speed, elevationAboveSea, frame);
  const alpha = loads.alpha;
  const orientation = orientationFor(frame, alpha, state.bank);
  const altitude = r - (RADIUS + state.surfaceElev);
  const verticalSpeed = state.v.x * radial.x + state.v.y * radial.y + state.v.z * radial.z;
  const flightPathAngle = Math.asin(clamp(frame.f.x * radial.x + frame.f.y * radial.y + frame.f.z * radial.z, -1, 1));
  const weight = limits.mass * limits.gravity;
  const stalled = loads.coeff.stall > 0.02 || speed < loads.stallSpeed * 1.02;
  const heading = headingDegrees(frame.f, radial);
  return {
    time: state.time,
    position: [state.p.x, state.p.y, state.p.z],
    velocity: [state.v.x, state.v.y, state.v.z],
    speed,
    verticalSpeed,
    altitude,
    elevation: r - RADIUS,
    radius: r,
    surfaceElevation: state.surfaceElev,
    seaLevel,
    airDensity: loads.rho,
    densityAltitude: Math.max(0, elevationAboveSea),
    angleOfAttack: alpha,
    bank: state.bank,
    bankDeg: state.bank * RAD_TO_DEG,
    headingDeg: heading,
    flightPathAngle,
    flightPathDeg: flightPathAngle * RAD_TO_DEG,
    commandedFlightPathDeg: loads.gammaCmd * RAD_TO_DEG,
    pitchInput: state.pitchInput,
    lift: loads.lift,
    drag: loads.drag,
    thrust: loads.thrust,
    loadFactor: loads.lift / weight,
    glideRatio: loads.drag > 1e-9 ? loads.lift / loads.drag : 0,
    stallSeverity: loads.coeff.stall,
    stallSpeed: loads.stallSpeed,
    stalled,
    grounded: state.grounded,
    crashed: state.crashed,
    impactSpeed: state.impactSpeed,
    contactCount: state.contactCount,
    flapPower: state.flapPower,
    flapPhase: state.flapPhase,
    tuckPower: state.tuckPower,
    brakePower: state.brakePower,
    controls: { ...state.lastInput },
    energy: 0.5 * limits.mass * speed * speed + limits.mass * limits.gravity * Math.max(0, r - RADIUS),
    orientation
  };
}

export class BirdFlight {
  constructor(options = {}) {
    if (!options || typeof options !== 'object') throw new TypeError('options must be an object');
    this.limits = BIRD_LIMITS;
    this._seaLevel = 0;
    this.state = null;
    this.reset(options);
  }

  reset(options = {}) {
    if (!options || typeof options !== 'object') throw new TypeError('reset options must be an object');
    const L = this.limits;
    const dir = readVector(options.direction === undefined ? [0, 0, 1] : options.direction, 'direction');
    const forward = tangentForward(dir, options.forward);
    const altitude = options.altitude === undefined ? L.defaultAltitude : Number(options.altitude);
    const speed = options.speed === undefined ? L.defaultSpeed : Number(options.speed);
    if (!Number.isFinite(altitude) || altitude < 0) throw new RangeError('altitude must be a non-negative finite number');
    if (!Number.isFinite(speed) || speed < 0) throw new RangeError('speed must be a non-negative finite number');
    const seaLevel = options.seaLevel === undefined ? 0 : Number(options.seaLevel);
    if (!Number.isFinite(seaLevel)) throw new TypeError('seaLevel must be finite');
    let surfaceElev = 0;
    const surfaceFn = options.surface === undefined ? null : readSurfaceFunction(options.surface, true);
    if (surfaceFn) surfaceElev = surfaceValue(surfaceFn, [dir.x, dir.y, dir.z]);
    const radius = RADIUS + surfaceElev + altitude;
    this._seaLevel = seaLevel;
    this.state = {
      p: { x: dir.x * radius, y: dir.y * radius, z: dir.z * radius },
      v: { x: forward.x * speed, y: forward.y * speed, z: forward.z * speed },
      fallback: { x: forward.x, y: forward.y, z: forward.z },
      bank: 0,
      pitchInput: 0,
      flapPower: 0,
      tuckPower: 0,
      brakePower: 0,
      flapPhase: 0,
      time: 0,
      surfaceElev,
      grounded: false,
      crashed: false,
      impactSpeed: 0,
      contactCount: 0,
      lastInput: { pitch: 0, bank: 0, flap: 0, tuck: 0, brake: 0 }
    };
    return this;
  }

  // Integrate one frame. Input/environment are never mutated; if validation or the surface
  // callback fails, the previous state is left untouched.
  step(dt, input = {}, environment) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) throw new RangeError('dt must be a non-negative finite number');
    const L = this.limits;
    const parsed = parseInput(input);
    const surfaceFn = readSurfaceFunction(environment);
    let seaLevel = environment && typeof environment === 'object' && environment.seaLevel !== undefined
      ? Number(environment.seaLevel)
      : this._seaLevel;
    if (!Number.isFinite(seaLevel)) throw new TypeError('environment.seaLevel must be finite');
    if (dt === 0) return buildTelemetry(this.state, L, seaLevel);

    const capped = Math.min(dt, L.maxDt);
    const substeps = Math.max(1, Math.ceil(capped / L.maxSubstep));
    const h = capped / substeps;

    const prev = this.state;
    const p = { ...prev.p };
    const v = { ...prev.v };
    let fallback = { ...prev.fallback };
    let bank = prev.bank;
    let pitchInput = prev.pitchInput;
    let flapPower = prev.flapPower;
    let tuckPower = prev.tuckPower;
    let brakePower = prev.brakePower;
    let flapPhase = prev.flapPhase;
    // Scratch state for the load model (only smoothed controls and pitch input matter).
    const scratch = { pitchInput, tuckPower, brakePower, flapPower, bank };

    for (let i = 0; i < substeps; i++) {
      const bankTarget = parsed.bank * L.maxBank;
      const bankRate = parsed.bank === 0 ? L.levelRate : L.rollRate;
      bank = stepToward(bank, bankTarget, bankRate * h);
      pitchInput = stepToward(pitchInput, parsed.pitch, L.pitchRate * h);
      flapPower = stepToward(flapPower, parsed.flap, 7 * h);
      tuckPower = stepToward(tuckPower, parsed.tuck, 6 * h);
      brakePower = stepToward(brakePower, parsed.brake, 6 * h);
      flapPhase += h * TAU * L.flapHz * (0.15 + 0.85 * flapPower);

      scratch.bank = bank;
      scratch.pitchInput = pitchInput;
      scratch.tuckPower = tuckPower;
      scratch.brakePower = brakePower;
      scratch.flapPower = flapPower;

      const frame = computeFrame(p, v, fallback);
      const { radial, speed, f, up0, right } = frame;
      const altitudeAboveSea = frame.r - RADIUS - seaLevel;
      const loads = loadModel(scratch, L, seaLevel, speed, altitudeAboveSea, frame);
      const { lift, drag, thrust, coeff } = loads;

      const cb = Math.cos(bank), sb = Math.sin(bank);
      // Lift direction: perpendicular to velocity, rolled toward the bird's right wing.
      const lx = up0.x * cb + right.x * sb;
      const ly = up0.y * cb + right.y * sb;
      const lz = up0.z * cb + right.z * sb;
      // Gentle roll-induced side area: banked lift is the only lateral force (coordinated turn).
      const invM = 1 / L.mass;
      const dragThrust = (-drag + thrust) * invM;
      const liftAccel = lift * invM;
      const ax = -radial.x * L.gravity + lx * liftAccel + f.x * dragThrust;
      const ay = -radial.y * L.gravity + ly * liftAccel + f.y * dragThrust;
      const az = -radial.z * L.gravity + lz * liftAccel + f.z * dragThrust;
      v.x += ax * h; v.y += ay * h; v.z += az * h;
      p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
      if (speed > 0.1) fallback = { x: f.x, y: f.y, z: f.z };
      // Keep coefficient referenced (avoids dead-code drift if force model is refactored).
      void coeff;
    }

    // Soft ceiling.
    let r = Math.hypot(p.x, p.y, p.z);
    const maxRadius = RADIUS + seaLevel + L.maxElevation;
    if (r > maxRadius) {
      const k = maxRadius / r;
      p.x *= k; p.y *= k; p.z *= k;
      const ux = p.x / maxRadius, uy = p.y / maxRadius, uz = p.z / maxRadius;
      const vr = v.x * ux + v.y * uy + v.z * uz;
      if (vr > 0) { v.x -= ux * vr; v.y -= uy * vr; v.z -= uz * vr; }
      r = maxRadius;
    }

    // Surface query happens once per public step, after integration. A failing callback
    // throws before anything is committed, leaving the previous state intact.
    const dirArray = [p.x / r, p.y / r, p.z / r];
    const surfaceElev = surfaceValue(surfaceFn, dirArray);
    let grounded = false;
    let crashed = prev.crashed;
    let impactSpeed = 0;
    let contactCount = prev.contactCount;
    const floorRadius = RADIUS + surfaceElev + L.minClearance;
    if (r < floorRadius) {
      const ux = p.x / r, uy = p.y / r, uz = p.z / r;
      const vr = v.x * ux + v.y * uy + v.z * uz;
      impactSpeed = Math.max(0, -vr);
      p.x = ux * floorRadius; p.y = uy * floorRadius; p.z = uz * floorRadius;
      // Cancel inward motion and scrub tangential speed against the ground.
      const outRadial = Math.max(0, vr);
      let tx = v.x - ux * vr, ty = v.y - uy * vr, tz = v.z - uz * vr;
      v.x = tx * 0.25 + ux * outRadial;
      v.y = ty * 0.25 + uy * outRadial;
      v.z = tz * 0.25 + uz * outRadial;
      grounded = true;
      contactCount++;
      if (impactSpeed > L.crashImpact) crashed = true;
    }

    const finalSpeed = Math.hypot(v.x, v.y, v.z);
    if (finalSpeed > 0.1) fallback = { x: v.x / finalSpeed, y: v.y / finalSpeed, z: v.z / finalSpeed };

    this._seaLevel = seaLevel;
    this.state = {
      p, v, fallback, bank, pitchInput, flapPower, tuckPower, brakePower, flapPhase,
      time: prev.time + capped,
      surfaceElev,
      grounded,
      crashed,
      impactSpeed,
      contactCount,
      lastInput: parsed
    };
    return buildTelemetry(this.state, L, seaLevel);
  }

  telemetry() {
    return buildTelemetry(this.state, this.limits, this._seaLevel);
  }
}

export function createBirdFlight(options) {
  return new BirdFlight(options);
}
