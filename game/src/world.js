// Aurora Run — the island of Vesper Cay: deterministic terrain, the ring
// course, the airfield, and every fixed prop (trees, village, boats, light).
// Pure data + height maths; render3d.js draws it, main.js flies over it.

export const RUNWAY = { x: -1900, z0: -1500, z1: -250, width: 46, elev: 14 };
export const WORLD_R = 4600;

// The course: ten rings around the island, home via the final-approach gate.
export const RINGS = [
  { x: -1650, y: 300, z: -950, yaw: 0.15, name: 'West Coast' },
  { x: -1200, y: 430, z: 150, yaw: 0.5, name: 'Pine Shelf' },
  { x: -300, y: 570, z: 950, yaw: 1.05, name: 'The Saddle' },
  { x: 800, y: 660, z: 1250, yaw: 1.55, name: 'Aurora Peak' },
  { x: 1750, y: 530, z: 700, yaw: 2.25, name: 'East Fall' },
  { x: 2150, y: 390, z: -250, yaw: 3.0, name: 'Harbour Turn' },
  { x: 1500, y: 330, z: -1250, yaw: -2.55, name: 'South Shoals' },
  { x: 400, y: 390, z: -1750, yaw: -1.7, name: 'Low Sun' },
  { x: -800, y: 300, z: -2050, yaw: -1.15, name: 'Homeward' },
  { x: -1900, y: 175, z: -2100, yaw: 0, name: 'Final Gate' },
];
export const RING_R = 56;

// Seeded RNG so every visit (and every screenshot) sees the same island.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Value noise with smooth interpolation, hashed from integer lattice points.
function hash(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return lerp(
    lerp(hash(ix, iz), hash(ix + 1, iz), sx),
    lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), sx), sz) * 2 - 1;
}
function fbm(x, z) {
  return noise(x, z) * 0.55 + noise(x * 2.13 + 7, z * 2.13 + 3) * 0.28
    + noise(x * 4.31 + 13, z * 4.31 + 9) * 0.17;
}

const PEAKS = [
  [850, 1050, 560, 950], [-250, 1850, 470, 1050], [1250, -550, 430, 900],
  [-950, 650, 340, 850], [250, 250, 300, 800], [-500, -1100, 230, 750],
  [1900, 1500, 300, 800],
];

/** Terrain height in metres. Sea level is 0; the runway terrace is 14. */
export function terrainH(x, z) {
  const r = Math.hypot(x / 3350, z / 3950);
  const mask = smooth(1.08, 0.52, r);
  let h = -30 + mask * 78 + mask * fbm(x * 0.00042, z * 0.00042) * 105;
  h += mask * Math.max(0, fbm(x * 0.0011 + 31, z * 0.0011 + 17)) * 120;
  for (const [px, pz, ph, pr] of PEAKS) {
    const d2 = ((x - px) / pr) ** 2 + ((z - pz) / pr) ** 2;
    if (d2 < 4) h += ph * Math.exp(-d2 * 1.6) * (0.35 + 0.65 * mask);
  }
  // Flatten the airfield terrace (runway + apron + a grass shoulder).
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - 120);
  const dz = z < RUNWAY.z0 - 160 ? RUNWAY.z0 - 160 - z
    : z > RUNWAY.z1 + 160 ? z - RUNWAY.z1 - 160 : 0;
  const dField = Math.hypot(dx, dz);
  h = lerp(RUNWAY.elev, h, smooth(60, 520, dField));
  // A gentle shelf for the harbour village on the east coast.
  const dVil = Math.hypot(x - 2150, z + 950);
  h = lerp(16, h, smooth(120, 620, dVil));
  return h;
}

export function onRunway(x, z, pad = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + pad
    && z >= RUNWAY.z0 - pad && z <= RUNWAY.z1 + pad;
}

// ---- fixed props, generated once -------------------------------------------

const rand = rng(20261219);

export const TREES = [];
for (let i = 0; i < 2600 && TREES.length < 720; i++) {
  const x = (rand() * 2 - 1) * 3400, z = (rand() * 2 - 1) * 3900;
  const h = terrainH(x, z);
  if (h < 12 || h > 300) continue;
  if (Math.abs(terrainH(x + 40, z) - h) > 26) continue;
  if (onRunway(x, z, 190)) continue;
  if (Math.hypot(x - 2150, z + 950) < 300) continue;
  TREES.push({ x, z, h, s: 0.75 + rand() * 0.9, tone: rand() });
}

export const HOUSES = [];
for (let i = 0; i < 46; i++) {
  const a = rand() * Math.PI * 2, d = 60 + rand() * 330;
  const x = 2150 + Math.cos(a) * d, z = -950 + Math.sin(a) * d * 0.8;
  const h = terrainH(x, z);
  if (h < 6) continue;
  HOUSES.push({ x, z, h, w: 22 + rand() * 20, d: 18 + rand() * 16,
    ht: 13 + rand() * 12, yaw: rand() * Math.PI, tone: rand() });
}

export const CLOUDS = [];
for (let i = 0; i < 52; i++) {
  CLOUDS.push({
    x: (rand() * 2 - 1) * 6200, z: (rand() * 2 - 1) * 6800,
    y: 820 + rand() * 420, r: 200 + rand() * 380, tone: rand(),
  });
}

export const BOATS = [
  [-2900, -600, 0.4], [-2600, 1500, 2.4], [2900, 400, -1.2],
  [2500, -2100, 0.9], [-1500, -3300, 1.8], [900, 3400, -0.5], [3200, 1900, 2.9],
].map(([x, z, yaw]) => ({ x, z, yaw }));

export const LIGHTHOUSE = { x: -2720, z: 820 };
LIGHTHOUSE.h = Math.max(6, terrainH(LIGHTHOUSE.x, LIGHTHOUSE.z));

// Sun low in the east-north-east: dawn over the harbour side of the island.
export const SUN = (() => {
  const v = [0.86, 0.30, 0.34];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
})();
