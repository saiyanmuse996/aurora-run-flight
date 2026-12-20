// Aurora Run — a small software 3D renderer on a 2D canvas: dawn sky, sea,
// shaded island mesh, airfield, ring course and the aircraft itself.
// Painter's algorithm throughout; no library, no assets, no network.

import { RUNWAY, RINGS, RING_R, TREES, HOUSES, CLOUDS, BOATS, LIGHTHOUSE,
  SUN, terrainH, rng } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16)];
}
function shade(hex, f, fog = 0, fogRgb = [216, 178, 150]) {
  const [r, g, b] = hexRgb(hex);
  const m = (c, fc) => Math.round(clamp(c * f, 0, 255) * (1 - fog) + fc * fog);
  return `rgb(${m(r, fogRgb[0])},${m(g, fogRgb[1])},${m(b, fogRgb[2])})`;
}
const fogOf = (d) => clamp(1 - Math.exp(-d / 6200), 0, 0.72);
function shadeRgb([r, g, b], f, fog = 0) {
  const m = (c, fc) => Math.round(clamp(c * f, 0, 255) * (1 - fog) + fc * fog);
  return `rgb(${m(r, 216)},${m(g, 178)},${m(b, 150)})`;
}
// Height -> colour ramp, blended smoothly so the island has no contour bands.
const RAMP = [[-34, '#1f6478'], [-5, '#2a7d8c'], [1.5, '#dec08e'], [14, '#7da653'],
  [60, '#54823e'], [180, '#35663a'], [300, '#476b3e'], [385, '#8a7c6a'],
  [475, '#efe9dd']].map(([h, c]) => [h, hexRgb(c)]);
function terrainColour(hgt, slope) {
  let i = 0;
  while (i < RAMP.length - 2 && hgt > RAMP[i + 1][0]) i++;
  const [h0, c0] = RAMP[i], [h1, c1] = RAMP[i + 1];
  const t = clamp((hgt - h0) / (h1 - h0), 0, 1);
  let col = c0.map((c, k) => lerp(c, c1[k], t));
  const rock = clamp((slope - 0.30) * 1.7, 0, 0.72);
  if (rock > 0 && hgt > 4) col = col.map((c, k) => lerp(c, [125, 112, 96][k], rock));
  return col;
}

// ---- vector helpers (plain [x,y,z] arrays) ---------------------------------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((c) => c / l); };
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Aircraft basis vectors from yaw / pitch / roll. Forward is +Z at yaw 0. */
export function basis(yaw, pitch, roll) {
  const fwd = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch)];
  let right = norm([Math.cos(yaw), 0, -Math.sin(yaw)]);
  let up = cross(fwd, right);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  right = norm(add(right.map((c) => c * cr), up.map((c) => c * -sr)));
  up = cross(fwd, right);
  // Re-orthogonalise: right must be perpendicular to fwd after the roll.
  right = norm(cross(up, fwd));
  up = norm(cross(fwd, right));
  return { fwd, right, up };
}

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    this.buildTerrain();
    const r = rng(777);
    this.stars = Array.from({ length: 130 }, () => [r(), r() * 0.42, 0.3 + r() * 0.7]);
    this.glitter = Array.from({ length: 420 }, () => {
      const x = (r() * 2 - 1) * 7000, z = (r() * 2 - 1) * 7000;
      return [x, z, r()];
    }).filter(([x, z]) => terrainH(x, z) < -6);
  }

  buildTerrain() {
    const step = 80, ext = 4720, n = Math.floor(ext * 2 / step);
    this.grid = [];
    for (let j = 0; j <= n; j++) {
      const row = [];
      for (let i = 0; i <= n; i++) {
        const x = -ext + i * step, z = -ext + j * step;
        row.push([x, terrainH(x, z), z]);
      }
      this.grid.push(row);
    }
    this.quads = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = this.grid[j][i], b = this.grid[j][i + 1];
      const c = this.grid[j + 1][i + 1], d = this.grid[j + 1][i];
      const cx = (a[0] + c[0]) / 2, cy = (a[1] + c[1]) / 2, cz = (a[2] + c[2]) / 2;
      const nrm = norm(cross(sub(b, a), sub(d, a)));
      const upN = nrm[1] < 0 ? nrm.map((v) => -v) : nrm;
      this.quads.push({ v: [a, b, c, d], c: [cx, cy, cz], n: upN, col: terrainColour(cy, 1 - upN[1]) });
    }
  }

  /** Set the camera; returns a projector world -> [sx, sy, depth] | null. */
  setCamera(pos, lookDir, roll, w, h, fovScale = 1) {
    const fwd = norm(lookDir);
    let right = norm(cross([0, 1, 0], fwd));
    if (Math.hypot(...right) < 0.01) right = [1, 0, 0];
    let up = norm(cross(fwd, right));
    const cr = Math.cos(roll), sr = Math.sin(roll);
    right = norm(add(right.map((c) => c * cr), up.map((c) => c * -sr)));
    up = norm(cross(fwd, right));
    this.cam = { pos, fwd, right, up };
    this.w = w; this.h = h;
    this.focal = h * 1.12 * fovScale;
    return (p) => this.project(p);
  }

  toCam(p) {
    const d = sub(p, this.cam.pos);
    return [dot(d, this.cam.right), dot(d, this.cam.up), dot(d, this.cam.fwd)];
  }
  project(p) {
    const [cx, cy, cz] = this.toCam(p);
    if (cz < 2) return null;
    return [this.w / 2 + cx / cz * this.focal, this.h / 2 - cy / cz * this.focal, cz];
  }

  /** Fill a world-space polygon, clipped against the near plane. */
  poly(pts, fill, stroke = null) {
    let cam = pts.map((p) => this.toCam(p));
    const clipped = [];
    for (let i = 0; i < cam.length; i++) {
      const a = cam[i], b = cam[(i + 1) % cam.length];
      if (a[2] >= 3) clipped.push(a);
      if ((a[2] >= 3) !== (b[2] >= 3)) {
        const t = (3 - a[2]) / (b[2] - a[2]);
        clipped.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), 3]);
      }
    }
    if (clipped.length < 3) return;
    const { ctx } = this;
    ctx.beginPath();
    clipped.forEach(([cx, cy, cz], i) => {
      const sx = this.w / 2 + cx / cz * this.focal;
      const sy = this.h / 2 - cy / cz * this.focal;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  line(a, b, style, width = 1) {
    const pa = this.project(a), pb = this.project(b);
    if (!pa || !pb) return;
    const { ctx } = this;
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
  }

  dot3(p, r, style) {
    const s = this.project(p);
    if (!s) return;
    const { ctx } = this;
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.arc(s[0], s[1], clamp(r / s[2] * this.focal, 0.6, 11), 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- scene layers ---------------------------------------------------------

  sky(t) {
    const { ctx, w, h } = this;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1e324e');
    g.addColorStop(0.26, '#47637e');
    g.addColorStop(0.42, '#b08d6c');
    g.addColorStop(0.54, '#ecb87f');
    g.addColorStop(1, '#d9ab7c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Stars fading out toward the dawn.
    ctx.fillStyle = '#dfe9f2';
    for (const [sx, sy, a] of this.stars) {
      ctx.globalAlpha = a * clamp(0.75 - sy * 1.6, 0, 0.8);
      ctx.fillRect(sx * w, sy * h, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;
    // Aurora ribbons overhead, fading as the dawn wins — the run's namesake.
    for (let band = 0; band < 3; band++) {
      const baseY = h * (0.05 + band * 0.055);
      const amp = h * (0.028 + band * 0.012);
      const hue = ['rgba(94,234,190,', 'rgba(64,200,220,', 'rgba(150,130,255,'][band];
      for (let layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const y = baseY + Math.sin(x / w * 5.2 + band * 1.7 + t * 0.12) * amp
            + Math.sin(x / w * 11 + band * 3.1) * amp * 0.35 + layer * 7;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = hue + (0.16 - layer * 0.045 - band * 0.03) + ')';
        ctx.lineWidth = 13 - layer * 4;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
    // Sun disc + glow, projected from its true direction.
    const sunPos = add(this.cam.pos, SUN, 9000);
    const s = this.project(sunPos);
    if (s) {
      const glow = ctx.createRadialGradient(s[0], s[1], 0, s[0], s[1], h * 0.55);
      glow.addColorStop(0, 'rgba(255,214,150,0.85)');
      glow.addColorStop(0.18, 'rgba(255,176,102,0.38)');
      glow.addColorStop(1, 'rgba(255,160,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffdfae';
      ctx.beginPath(); ctx.arc(s[0], s[1], h * 0.027, 0, Math.PI * 2); ctx.fill();
    }
    void t;
  }

  clouds(t) {
    const { ctx } = this;
    const sorted = CLOUDS
      .map((c) => ({ c, d: dot(sub([c.x, c.y, c.z], this.cam.pos), this.cam.fwd) }))
      .filter((e) => e.d > 200)
      .sort((a, b) => b.d - a.d);
    for (const { c } of sorted) {
      const drift = (t * 6) % 14000;
      const p = this.project([c.x + drift * 0.14, c.y, c.z]);
      if (!p) continue;
      const r = c.r / p[2] * this.focal;
      if (r < 6 || p[0] < -r * 2 || p[0] > this.w + r * 2) continue;
      const warm = c.tone;
      for (let i = 0; i < 5; i++) {
        const ox = (i - 2.5) * r * 0.34, oy = Math.sin(i * 2.1 + c.tone * 9) * r * 0.07;
        const rr = r * (0.42 - Math.abs(i - 2.5) * 0.055);
        ctx.fillStyle = `rgba(${246 + warm * 8},${228 + warm * 6},${208},${0.13})`;
        ctx.beginPath();
        ctx.ellipse(p[0] + ox, p[1] + oy, rr, rr * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(120,110,130,0.08)';
      ctx.beginPath();
      ctx.ellipse(p[0], p[1] + r * 0.16, r * 0.95, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  sea(t) {
    const e = 16000, cx = this.cam.pos[0], cz = this.cam.pos[2];
    this.poly([[cx - e, 0, cz - e], [cx + e, 0, cz - e],
      [cx + e, 0, cz + e], [cx - e, 0, cz + e]], '#3d8296');
    // A second, nearer sheet in a deeper tone gives the water some body.
    const e2 = 5200;
    this.poly([[cx - e2, 0.4, cz - e2], [cx + e2, 0.4, cz - e2],
      [cx + e2, 0.4, cz + e2], [cx - e2, 0.4, cz + e2]], 'rgba(20,82,100,0.42)');
    // Sun glitter + wave flecks.
    const { ctx } = this;
    for (const [x, z, s] of this.glitter) {
      const d = Math.hypot(x - cx, z - cz);
      if (d > 6500 || d < 120) continue;
      const p = this.project([x, 1, z]);
      if (!p) continue;
      const tw = 0.5 + 0.5 * Math.sin(t * 1.7 + s * 40);
      const sunSide = clamp((x - cx) / 4000 + 0.6, 0.08, 1);
      ctx.strokeStyle = `rgba(255,${205 + s * 30},150,${0.20 * tw * sunSide})`;
      ctx.lineWidth = 1.4;
      const len = clamp(1500 / p[2], 2, 15) * (0.5 + s);
      ctx.beginPath(); ctx.moveTo(p[0] - len / 2, p[1]); ctx.lineTo(p[0] + len / 2, p[1]); ctx.stroke();
    }
  }

  terrain() {
    const cam = this.cam.pos;
    const draw = [];
    for (const q of this.quads) {
      const dx = q.c[0] - cam[0], dz = q.c[2] - cam[2];
      const dist2 = dx * dx + dz * dz;
      if (dist2 > 5800 * 5800) continue;
      const depth = dot(sub(q.c, cam), this.cam.fwd);
      if (depth < -160) continue;
      draw.push({ q, depth, dist: Math.sqrt(dist2) });
    }
    draw.sort((a, b) => b.depth - a.depth);
    for (const { q, dist } of draw) {
      const hgt = q.c[1];
      const lit = hgt < -4 ? 0.97 : 0.60 + 0.58 * clamp(dot(q.n, SUN), 0, 1);
      this.poly(q.v, shadeRgb(q.col, lit, fogOf(dist)));
    }
  }

  box(cx, cy, cz, w, h, d, yaw, wall, roof) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corner = (lx, ly, lz) => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    const hw = w / 2, hd = d / 2;
    const faces = [
      { v: [corner(-hw, 0, hd), corner(hw, 0, hd), corner(hw, h, hd), corner(-hw, h, hd)], f: 0.95 },
      { v: [corner(hw, 0, -hd), corner(-hw, 0, -hd), corner(-hw, h, -hd), corner(hw, h, -hd)], f: 0.62 },
      { v: [corner(hw, 0, hd), corner(hw, 0, -hd), corner(hw, h, -hd), corner(hw, h, hd)], f: 1.08 },
      { v: [corner(-hw, 0, -hd), corner(-hw, 0, hd), corner(-hw, h, hd), corner(-hw, h, -hd)], f: 0.74 },
    ];
    const dist = Math.hypot(cx - this.cam.pos[0], cz - this.cam.pos[2]);
    const fog = fogOf(dist);
    faces.sort((a, b) => dot(sub(b.v[0], this.cam.pos), this.cam.fwd)
      - dot(sub(a.v[0], this.cam.pos), this.cam.fwd));
    for (const f of faces) this.poly(f.v, shade(wall, f.f, fog));
    // Pitched roof.
    const ridge = h + Math.min(w, d) * 0.34;
    this.poly([corner(-hw - 1.5, h, hd + 1.5), corner(hw + 1.5, h, hd + 1.5),
      corner(hw + 1.5, ridge, 0), corner(-hw - 1.5, ridge, 0)], shade(roof, 1.05, fog));
    this.poly([corner(hw + 1.5, h, -hd - 1.5), corner(-hw - 1.5, h, -hd - 1.5),
      corner(-hw - 1.5, ridge, 0), corner(hw + 1.5, ridge, 0)], shade(roof, 0.7, fog));
  }

  props(t) {
    const cam = this.cam.pos;
    // Village with lit windows.
    for (const hs of HOUSES) {
      if (Math.hypot(hs.x - cam[0], hs.z - cam[2]) > 4200) continue;
      const wall = ['#e8dcc4', '#d9c8ae', '#cfe0e2', '#e5cfc0'][Math.floor(hs.tone * 4)];
      const roof = ['#9a4a38', '#6e4a3a', '#54606e'][Math.floor(hs.tone * 3) % 3];
      this.box(hs.x, hs.h - 1, hs.z, hs.w, hs.ht, hs.d, hs.yaw, wall, roof);
      if (Math.hypot(hs.x - cam[0], hs.z - cam[2]) < 1900) {
        this.dot3([hs.x, hs.h + hs.ht * 0.55, hs.z], 2.4, 'rgba(255,196,110,0.95)');
      }
    }
    // Airfield buildings: two hangars, tower, clubhouse.
    const ex = RUNWAY.x + 150;
    this.box(ex, RUNWAY.elev, -1250, 90, 26, 70, 0, '#b9c4c2', '#3f6b74');
    this.box(ex, RUNWAY.elev, -1080, 90, 26, 70, 0, '#c8cfc9', '#8a4a3a');
    this.box(ex + 30, RUNWAY.elev, -760, 34, 58, 34, 0, '#e3dac6', '#3f6b74');
    this.box(ex + 30, RUNWAY.elev + 58, -760, 44, 15, 44, 0, '#274b5c', '#22303a');
    this.box(ex, RUNWAY.elev, -560, 80, 20, 44, 0, '#eadfc8', '#9a4a38');
    // Lighthouse with a slow rotating beam.
    const L = LIGHTHOUSE;
    for (let i = 0; i < 5; i++) {
      const y0 = L.h + i * 13, r0 = 11 - i * 0.9;
      const seg = [];
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI * 2;
        seg.push([L.x + Math.cos(a) * r0, y0 + 13, L.z + Math.sin(a) * r0]);
      }
      const segB = seg.map(([x, , z]) => [x, y0, z]);
      for (let k = 0; k < 8; k++) {
        this.poly([segB[k], segB[(k + 1) % 8], seg[(k + 1) % 8], seg[k]],
          shade(i % 2 ? '#c64b3a' : '#f2ead8', 0.75 + 0.3 * Math.cos(k / 8 * Math.PI * 2 - 0.7)));
      }
    }
    const lamp = [L.x, L.h + 70, L.z];
    const beamA = t * 0.45;
    const beamEnd = [L.x + Math.cos(beamA) * 900, L.h + 40, L.z + Math.sin(beamA) * 900];
    this.poly([lamp, add(beamEnd, [0, 46, 0]), add(beamEnd, [0, -46, 0])],
      'rgba(255,226,160,0.13)');
    this.dot3(lamp, 7, 'rgba(255,236,180,0.95)');
    // Boats: hull + white sail.
    for (const b of BOATS) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      const pt = (lx, ly, lz) => [b.x + lx * c + lz * s, ly, b.z - lx * s + lz * c];
      this.poly([pt(-16, 1, -5), pt(20, 1, 0), pt(-16, 1, 5), pt(-16, 6, 0)], '#7a4a36');
      this.poly([pt(-2, 5, 0), pt(-2, 42, 0), pt(16, 6, 0)], 'rgba(250,246,236,0.95)');
      this.poly([pt(-4, 5, 0), pt(-4, 36, 0), pt(-16, 6, 0)], 'rgba(232,224,208,0.9)');
    }
    // Trees, far to near, two-triangle conifers.
    const near = TREES
      .map((tr) => ({ tr, d: Math.hypot(tr.x - cam[0], tr.z - cam[2]) }))
      .filter((e) => e.d < 3000)
      .sort((a, b) => b.d - a.d);
    for (const { tr, d } of near) {
      const hgt = 26 * tr.s, wid = 10 * tr.s;
      const col = shade(tr.tone > 0.5 ? '#2f5d3a' : '#3a6b40', 0.85, fogOf(d));
      this.poly([[tr.x - wid, tr.h, tr.z], [tr.x + wid, tr.h, tr.z],
        [tr.x, tr.h + hgt, tr.z]], col);
      this.poly([[tr.x, tr.h, tr.z - wid], [tr.x, tr.h, tr.z + wid],
        [tr.x, tr.h + hgt * 0.92, tr.z]], shade('#35663e', 0.7, fogOf(d)));
    }
  }

  runway(t) {
    const { x, z0, z1, width, elev } = RUNWAY;
    const hw = width / 2, y = elev + 0.35;
    // Apron + taxiway.
    this.poly([[x + hw, y - 0.1, -1400], [x + 175, y - 0.1, -1400],
      [x + 175, y - 0.1, -480], [x + hw, y - 0.1, -480]], '#4c585a');
    // Asphalt with a dawn sheen.
    this.poly([[x - hw, y, z0], [x + hw, y, z0], [x + hw, y, z1], [x - hw, y, z1]], '#39424a');
    this.poly([[x - hw, y + 0.05, z0], [x - hw + 7, y + 0.05, z0],
      [x - hw + 7, y + 0.05, z1], [x - hw, y + 0.05, z1]], 'rgba(255,190,130,0.16)');
    // Threshold bars + centreline dashes + touchdown marks.
    for (let i = 0; i < 5; i++) {
      const bx = x - hw + 5 + i * (width - 10) / 6;
      this.poly([[bx, y + 0.1, z0 + 14], [bx + 4.4, y + 0.1, z0 + 14],
        [bx + 4.4, y + 0.1, z0 + 62], [bx, y + 0.1, z0 + 62]], '#f4efe2');
      this.poly([[bx, y + 0.1, z1 - 62], [bx + 4.4, y + 0.1, z1 - 62],
        [bx + 4.4, y + 0.1, z1 - 14], [bx, y + 0.1, z1 - 14]], '#f4efe2');
    }
    for (let z = z0 + 110; z < z1 - 90; z += 92) {
      this.poly([[x - 1.4, y + 0.1, z], [x + 1.4, y + 0.1, z],
        [x + 1.4, y + 0.1, z + 46], [x - 1.4, y + 0.1, z + 46]], '#f4efe2');
    }
    // Edge + approach lights, sequenced flashers running to the threshold.
    for (let z = z0; z <= z1; z += 78) {
      this.dot3([x - hw - 3, y + 1.4, z], 2.2, 'rgba(255,214,140,0.95)');
      this.dot3([x + hw + 3, y + 1.4, z], 2.2, 'rgba(255,214,140,0.95)');
    }
    for (let i = 1; i <= 7; i++) {
      const z = z0 - i * 64;
      const gy = Math.max(terrainH(x, z), 2);
      const flash = (Math.floor(t * 2.2) % 7) === (7 - i);
      this.dot3([x, gy + 3, z], flash ? 5 : 2.6,
        flash ? 'rgba(255,255,240,1)' : 'rgba(255,220,160,0.85)');
      this.dot3([x - 14, gy + 3, z], 2, 'rgba(255,220,160,0.7)');
      this.dot3([x + 14, gy + 3, z], 2, 'rgba(255,220,160,0.7)');
    }
    // PAPI lights beside the touchdown zone.
    const papi = [[1, 1, 0, 0]];
    void papi;
    for (let i = 0; i < 4; i++) {
      this.dot3([x - hw - 16 - i * 7, y + 1.6, z0 + 300], 2.6,
        i < 2 ? 'rgba(255,240,220,0.98)' : 'rgba(255,80,60,0.98)');
    }
    // Runway designator, readable on approach.
    const num = this.project([x, y + 1, z0 + 120]);
    if (num && num[2] < 2600) {
      const { ctx } = this;
      ctx.save();
      ctx.translate(num[0], num[1]);
      ctx.fillStyle = 'rgba(244,239,226,0.92)';
      ctx.font = `700 ${clamp(24000 / num[2], 7, 38)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('36', 0, 0);
      ctx.restore();
    }
    // Windsock.
    const wx = x + 90, wz = -1180;
    this.line([wx, elev, wz], [wx, elev + 22, wz], '#d8d2c2', 2);
    const sock = 0.6 + 0.2 * Math.sin(t * 2.3);
    this.poly([[wx, elev + 22, wz], [wx + 17 * sock, elev + 20.5, wz + 5],
      [wx, elev + 18.6, wz]], '#e8734a');
  }

  rings(state, t) {
    const items = RINGS.map((ring, i) => ({
      ring, i,
      depth: dot(sub([ring.x, ring.y, ring.z], this.cam.pos), this.cam.fwd),
    })).filter((e) => e.depth > 10 && e.i >= state.nextRing)
      .sort((a, b) => b.depth - a.depth);
    const { ctx } = this;
    for (const { ring, i, depth } of items) {
      const next = i === state.nextRing;
      const nrm = [Math.sin(ring.yaw), 0, Math.cos(ring.yaw)];
      const side = [Math.cos(ring.yaw), 0, -Math.sin(ring.yaw)];
      const pts = [];
      for (let k = 0; k <= 44; k++) {
        const a = k / 44 * Math.PI * 2;
        pts.push(add(add([ring.x, ring.y, ring.z], side, Math.cos(a) * RING_R),
          [0, 1, 0], Math.sin(a) * RING_R));
      }
      const scr = pts.map((p) => this.project(p));
      if (scr.some((p) => !p)) continue;
      // Translucent disc + beacon pillar for the active ring.
      if (next) {
        const gy = Math.max(terrainH(ring.x, ring.z), 0);
        this.poly([[ring.x - 3, gy, ring.z], [ring.x + 3, gy, ring.z],
          [ring.x + 3, ring.y - RING_R, ring.z], [ring.x - 3, ring.y - RING_R, ring.z]],
          'rgba(255,190,90,0.10)');
        ctx.beginPath();
        scr.forEach((p, k) => k === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,196,96,0.07)';
        ctx.fill();
      }
      const pulse = next ? 1 + 0.16 * Math.sin(t * 4.2) : 1;
      const width = clamp(1500 / depth, 1.6, 15) * pulse;
      const drawRing = (style, wdt) => {
        ctx.beginPath();
        scr.forEach((p, k) => k === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
        ctx.closePath();
        ctx.strokeStyle = style; ctx.lineWidth = wdt; ctx.stroke();
      };
      if (next) drawRing('rgba(255,170,60,0.30)', width * 2.6);
      drawRing(next ? '#ffb84d' : 'rgba(94,209,196,0.55)', width);
      drawRing(next ? '#ffe6b8' : 'rgba(190,240,232,0.5)', width * 0.38);
      // Chevron markers + number on the active ring.
      if (next && depth < 2600) {
        const top = this.project([ring.x, ring.y + RING_R + 16, ring.z]);
        if (top) {
          ctx.fillStyle = '#ffe2ae';
          ctx.font = `700 ${clamp(15000 / depth, 11, 30)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), top[0], top[1]);
        }
      }
      void nrm;
    }
  }

  // ---- the aircraft ----------------------------------------------------------

  aircraft(state, t, cockpit = false) {
    const { fwd, right, up } = basis(state.yaw, state.pitch, state.roll);
    const origin = state.pos;
    const P = (x, y, z) => add(add(add(origin, right, x), up, y), fwd, z);
    const faces = [];
    const quad = (pts, col, f = 1) => faces.push({ pts, col, f });
    const slab = (pts, thick, col, f = 1) => {
      const top = pts.map(([x, y, z]) => [x, y + thick / 2, z]);
      const bot = pts.map(([x, y, z]) => [x, y - thick / 2, z]);
      quad(top, col, f * 1.12);
      quad([...bot].reverse(), col, f * 0.62);
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length;
        quad([top[i], top[j], bot[j], bot[i]], col, f * 0.85);
      }
    };

    const cream = '#f3ead6', teal = '#17616e', orange = '#e8734a', dark = '#22303a';
    // Fuselage: tapered octagonal sections, tail to spinner.
    const sections = [
      [-11.5, 0.55, 1.2], [-8, 1.15, 0.9], [-3, 1.85, 0.55], [2, 2.15, 0.35],
      [6, 2.0, 0.3], [9.5, 1.55, 0.25], [11.6, 0.8, 0.2],
    ];
    for (let s = 0; s < sections.length - 1; s++) {
      const [z0, r0, y0] = sections[s], [z1, r1, y1] = sections[s + 1];
      for (let k = 0; k < 8; k++) {
        const a0 = k / 8 * Math.PI * 2, a1 = (k + 1) / 8 * Math.PI * 2;
        const belly = Math.sin((a0 + a1) / 2) < -0.25;
        quad([
          [Math.cos(a0) * r0, y0 + Math.sin(a0) * r0 * 0.92, z0],
          [Math.cos(a1) * r0, y0 + Math.sin(a1) * r0 * 0.92, z0],
          [Math.cos(a1) * r1, y1 + Math.sin(a1) * r1 * 0.92, z1],
          [Math.cos(a0) * r1, y1 + Math.sin(a0) * r1 * 0.92, z1],
        ], belly ? teal : cream, 0.72 + 0.4 * Math.max(0, Math.sin((a0 + a1) / 2 + 0.7)));
      }
    }
    // Orange cheatline along each flank.
    for (const sgn of [-1, 1]) {
      quad([[sgn * 1.95, 0.15, -6], [sgn * 2.18, 0.05, 2], [sgn * 2.02, 0.0, 7],
        [sgn * 1.7, -0.55, -6]], orange, 0.95);
    }
    // Canopy: glasshouse with a dawn highlight.
    const canopy = [[-1.25, 1.7, -1.5], [1.25, 1.7, -1.5], [1.45, 2.5, 1.5],
      [0.9, 2.9, 4.2], [-0.9, 2.9, 4.2], [-1.45, 2.5, 1.5]];
    quad([canopy[5], canopy[4], canopy[3], canopy[2], canopy[1], canopy[0]], '#9fd4dd', 1.25);
    quad([[-1.45, 2.5, 1.5], [-0.9, 2.9, 4.2], [0.9, 2.9, 4.2], [1.45, 2.5, 1.5]],
      '#c9ecf2', 1.35);
    quad([[-0.35, 2.95, 0.4], [0.1, 3.0, 0.4], [0.35, 2.92, 4.0], [-0.1, 2.9, 4.0]],
      '#ffffff', 1.5);
    // Main wing (low, slight dihedral, orange tips) + flaps + ailerons.
    for (const sgn of [-1, 1]) {
      slab([[sgn * 1.2, -0.55, 4.6], [sgn * 12.2, 0.55, 2.2],
        [sgn * 12.2, 0.55, -1.6], [sgn * 1.2, -0.55, -2.4]], 0.42, teal);
      slab([[sgn * 10.3, 0.42, 2.55], [sgn * 12.2, 0.55, 2.2],
        [sgn * 12.2, 0.55, -1.6], [sgn * 10.3, 0.42, -1.75]], 0.46, orange);
      const flapDrop = state.flaps * 0.55;
      slab([[sgn * 1.6, -0.6, -2.4], [sgn * 6.4, -0.12, -2.15],
        [sgn * 6.4, -0.12 - flapDrop, -3.6], [sgn * 1.6, -0.6 - flapDrop, -3.8]],
        0.3, '#1d7282');
      const ail = state.roll * 0.5 * sgn;
      slab([[sgn * 6.6, -0.1, -2.1], [sgn * 10.1, 0.4, -1.8],
        [sgn * 10.1, 0.4 + ail, -3.1], [sgn * 6.6, -0.1 + ail, -3.4]], 0.28, '#1d7282');
    }
    // Tailplane + fin with the dawn-disc marking.
    for (const sgn of [-1, 1]) {
      slab([[sgn * 0.5, 1.5, -9.2], [sgn * 5.6, 1.85, -10.2],
        [sgn * 5.6, 1.85, -12.2], [sgn * 0.5, 1.5, -12.4]], 0.34, teal);
    }
    for (const sgn of [-1, 1]) {
      quad([[sgn * 0.24, 1.6, -8.6], [sgn * 0.24, 5.6, -11.2],
        [sgn * 0.24, 5.9, -12.6], [sgn * 0.24, 1.7, -12.7]], teal, sgn > 0 ? 1.05 : 0.78);
      quad([[sgn * 0.3, 3.1, -10.6], [sgn * 0.3, 5.2, -11.6],
        [sgn * 0.3, 5.35, -12.45], [sgn * 0.3, 3.2, -12.4]], orange, sgn > 0 ? 1.1 : 0.85);
    }
    quad([[-0.24, 5.6, -11.2], [0.24, 5.6, -11.2], [0.24, 5.9, -12.6],
      [-0.24, 5.9, -12.6]], orange, 1.15);
    // Gear: struts, spats and wheels when down.
    if (state.gear > 0.05) {
      const g = state.gear;
      for (const sgn of [-1, 1]) {
        quad([[sgn * 3.4, -0.8, 2.6], [sgn * 3.9, -0.8, 2.6],
          [sgn * 3.9, -0.8 - 3.4 * g, 2.2], [sgn * 3.4, -0.8 - 3.4 * g, 2.2]], dark);
        const wy = -4.5 * g, wz = 2.2;
        const wheel = [];
        for (let k = 0; k < 10; k++) {
          const a = k / 10 * Math.PI * 2;
          wheel.push([sgn * 3.65, wy + Math.sin(a) * 1.25, wz + Math.cos(a) * 1.25]);
        }
        quad(wheel, '#161c22', 0.9);
        quad([[sgn * 3.2, -2.2 * g, 3.6], [sgn * 4.1, -2.2 * g, 3.6],
          [sgn * 4.1, -4.4 * g, 1.2], [sgn * 3.2, -4.4 * g, 1.2]], teal, 0.9);
      }
      quad([[-0.3, -1.2, 9.2], [0.3, -1.2, 9.2], [0.3, -1.2 - 3 * g, 9.0],
        [-0.3, -1.2 - 3 * g, 9.0]], dark);
      const nose = [];
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * Math.PI * 2;
        nose.push([0, -4.6 * g + Math.sin(a) * 0.95, 9.0 + Math.cos(a) * 0.95]);
      }
      quad(nose, '#161c22', 0.9);
    }

    const world = faces.map((f) => {
      const pts = f.pts.map(([x, y, z]) => P(x, y, z));
      const depth = pts.reduce((s, p) => s + dot(sub(p, this.cam.pos), this.cam.fwd), 0) / pts.length;
      return { pts, col: f.col, f: f.f, depth };
    }).sort((a, b) => b.depth - a.depth);
    for (const f of world) {
      if (cockpit && f.depth < 4) continue;
      this.poly(f.pts, shade(f.col, f.f), 'rgba(20,34,42,0.18)');
    }
    // Spinner + blurred prop disc + one frozen blade arc.
    const nose = P(0, 0.2, 12.4);
    const propR = 6.4;
    const disc = [];
    for (let k = 0; k <= 36; k++) {
      const a = k / 36 * Math.PI * 2;
      disc.push(P(Math.cos(a) * propR, 0.2 + Math.sin(a) * propR, 12.1));
    }
    const scr = disc.map((p) => this.project(p));
    if (!cockpit && scr.every(Boolean)) {
      const { ctx } = this;
      ctx.beginPath();
      scr.forEach((p, k) => k === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
      ctx.closePath();
      ctx.fillStyle = `rgba(30,40,48,${0.10 + state.throttle * 0.13})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,230,210,0.16)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      const bladeA = t * (14 + state.throttle * 46);
      if (state.throttle <= 0.35) {
      for (const off of [0, Math.PI]) {
        const tip = P(Math.cos(bladeA + off) * propR * 0.96,
          0.2 + Math.sin(bladeA + off) * propR * 0.96, 12.15);
        this.line(nose, tip, 'rgba(24,32,40,0.4)', 2);
      }
      }
    }
    this.dot3(nose, 0.55, '#e8734a');
    // Navigation lights + strobe.
    if (!cockpit) {
      this.dot3(P(-12.2, 0.6, 0.4), 0.34, 'rgba(255,70,60,0.95)');
      this.dot3(P(12.2, 0.6, 0.4), 0.34, 'rgba(80,255,150,0.95)');
      if (Math.sin(t * 6.5) > 0.92) this.dot3(P(0, 1.8, -12.6), 0.5, 'rgba(255,255,255,1)');
    }
  }

  particles(list) {
    for (const p of list) {
      const a = clamp(p.life / p.max, 0, 1);
      this.dot3(p.pos, p.r, p.col.replace('A', String(a * p.alpha)));
    }
  }

  birds(t) {
    const { ctx } = this;
    for (let i = 0; i < 9; i++) {
      const bx = -2400 + ((t * 26 + i * 340) % 5200);
      const bz = -300 + Math.sin(i * 2.7) * 700 + i * 60;
      const by = 430 + Math.sin(t * 0.9 + i) * 26;
      const p = this.project([bx, by, bz]);
      if (!p || p[2] > 3600) continue;
      const s = clamp(9000 / p[2], 3, 17);
      const flap = Math.sin(t * 7 + i * 1.7) * s * 0.55;
      ctx.strokeStyle = 'rgba(28,40,52,0.75)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(p[0] - s, p[1] - flap);
      ctx.quadraticCurveTo(p[0] - s * 0.3, p[1] + s * 0.18, p[0], p[1]);
      ctx.quadraticCurveTo(p[0] + s * 0.3, p[1] + s * 0.18, p[0] + s, p[1] - flap);
      ctx.stroke();
    }
  }
}
