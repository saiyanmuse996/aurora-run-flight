// Aurora Run — flight instruments: HUD tapes, gauge cluster, cockpit panel,
// title / pause / debrief overlays. Everything is drawn on the same canvas.

import { RINGS } from './world.js';
import { MISSIONS, missionOf } from './systems.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const CREAM = '#f6ecd8', TEAL = '#5ed1c4', GOLD = '#ffb84d', RED = '#ff6a55';
const PANEL = 'rgba(7,22,30,0.58)', EDGE = 'rgba(190,230,225,0.28)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
}
function text(ctx, s, x, y, size, col = CREAM, align = 'left', weight = 600) {
  ctx.fillStyle = col;
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
export const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const headingDeg = (yaw) => ((Math.round(yaw * 180 / Math.PI) % 360) + 360) % 360;

/** Round gauge with ticks, needle and a digital readout. */
function gauge(ctx, cx, cy, r, frac, label, value, col = TEAL) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,28,38,0.88)'; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    const inner = i % 5 === 0 ? r * 0.78 : r * 0.86;
    ctx.strokeStyle = 'rgba(230,240,235,0.65)';
    ctx.lineWidth = i % 5 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.18, cy - Math.sin(a) * r * 0.18);
  ctx.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  text(ctx, label, cx, cy + r * 0.52, Math.max(9, r * 0.3), 'rgba(220,235,230,0.75)', 'center', 700);
  text(ctx, value, cx, cy - r * 0.42, Math.max(11, r * 0.42), CREAM, 'center', 800);
}

/** Artificial horizon ball. */
function horizon(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const dy = clamp(pitch * r * 1.5, -r, r);
  ctx.fillStyle = '#3d7ea6';
  ctx.fillRect(-r * 1.6, -r * 1.6 + dy, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(-r * 1.6, dy, r * 3.2, r * 1.6);
  ctx.strokeStyle = CREAM; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, dy); ctx.lineTo(r * 1.6, dy); ctx.stroke();
  ctx.strokeStyle = 'rgba(246,236,216,0.7)'; ctx.lineWidth = 1;
  for (const off of [-0.45, 0.45]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, dy + off * r);
    ctx.lineTo(r * 0.34, dy + off * r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = EDGE; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
}

/** Vertical tape (speed / altitude) with a boxed current value. */
function tape(ctx, x, y, w, h, value, step, label, unit, col = TEAL) {
  panel(ctx, x, y, w, h, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  const pxPer = h / (step * 6);
  const base = Math.floor(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    const ty = y + h / 2 - (v - value) * pxPer;
    if (ty < y + 8 || ty > y + h - 8) continue;
    ctx.strokeStyle = 'rgba(230,240,235,0.55)';
    ctx.beginPath(); ctx.moveTo(x + w - 14, ty); ctx.lineTo(x + w - 5, ty); ctx.stroke();
    text(ctx, String(Math.round(v)), x + w - 18, ty, 12, 'rgba(235,242,238,0.85)', 'right', 600);
  }
  ctx.restore();
  // Current-value box with a pointer.
  const bw = w - 8;
  ctx.beginPath();
  ctx.roundRect(x + 4, y + h / 2 - 17, bw, 34, 7);
  ctx.fillStyle = 'rgba(6,26,34,0.95)'; ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, String(Math.round(value)), x + w / 2, y + h / 2 - 1, 21, CREAM, 'center', 800);
  text(ctx, `${label} ${unit}`, x + w / 2, y + 15, 10.5, col, 'center', 800);
}

function compass(ctx, cx, y, w, yaw) {
  panel(ctx, cx - w / 2, y, w, 44, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, 44, 10); ctx.clip();
  const hdg = headingDeg(yaw);
  const pxPer = w / 90;
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((hdg + d) % 360 + 360) % 360;
    const x = cx + d * pxPer;
    const major = deg % 30 === 0;
    ctx.strokeStyle = 'rgba(230,240,235,0.7)';
    ctx.beginPath();
    ctx.moveTo(x, y + 30);
    ctx.lineTo(x, y + (major ? 18 : 24));
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg / 10);
      text(ctx, label, x, y + 11, 13, deg === 0 ? GOLD : CREAM, 'center', 800);
    }
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx - 7, y + 44); ctx.lineTo(cx + 7, y + 44); ctx.lineTo(cx, y + 34);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(hdg).padStart(3, '0')}°`, cx, y + 58, 15, CREAM, 'center', 800);
}

export function drawHud(ctx, w, h, s, project, t) {
  const speedKt = s.speed * 1.944;
  const altFt = Math.max(0, s.pos[1] * 3.281);
  compass(ctx, w / 2, 16, Math.min(460, w * 0.42), s.yaw);
  tape(ctx, 18, h * 0.30, 92, h * 0.34, speedKt, 20, 'SPEED', 'kt');
  tape(ctx, w - 110, h * 0.30, 92, h * 0.34, altFt, 200, 'ALT', 'ft', GOLD);

  // Score block, top-left.
  panel(ctx, 18, 16, 196, 86);
  text(ctx, `AURORA RUN · ${missionOf(s).name.toUpperCase()}`, 34, 36, 12, GOLD, 'left', 800);
  text(ctx, `SCORE ${s.score.toLocaleString('en-US')}`, 34, 58, 19, CREAM, 'left', 800);
  text(ctx, `RING ${Math.min(s.nextRing + 1, 10)}/10   ${fmtTime(s.time)}`, 34, 82, 14, TEAL, 'left', 700);
  // Course block, top-right.
  panel(ctx, w - 214, 16, 196, 86);
  const ring = RINGS[s.nextRing];
  if (ring) {
    const d = Math.hypot(ring.x - s.pos[0], ring.y - s.pos[1], ring.z - s.pos[2]);
    text(ctx, `NEXT · ${ring.name.toUpperCase()}`, w - 198, 36, 13, GOLD, 'left', 800);
    text(ctx, `${Math.round(d)} m`, w - 198, 58, 19, CREAM, 'left', 800);
    // Bearing arrow relative to heading.
    const bearing = Math.atan2(ring.x - s.pos[0], ring.z - s.pos[2]);
    let rel = bearing - s.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    ctx.save();
    ctx.translate(w - 52, 62);
    ctx.rotate(rel);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, 'then land on 36', w - 198, 82, 13, 'rgba(220,235,230,0.8)', 'left', 600);
  } else {
    text(ctx, 'COURSE CLEAR', w - 198, 36, 13, TEAL, 'left', 800);
    text(ctx, 'Land on runway 36', w - 198, 58, 17, CREAM, 'left', 800);
    text(ctx, 'gentle = big bonus', w - 198, 82, 13, 'rgba(220,235,230,0.8)', 'left', 600);
  }

  // Centre reticle + pitch ladder.
  const cx = w / 2, cy = h / 2;
  ctx.strokeStyle = 'rgba(246,236,216,0.55)';
  ctx.lineWidth = 1.4;
  for (const off of [-90, -45, 45, 90]) {
    const yy = cy + off + s.pitch * 260;
    if (yy < 90 || yy > h - 170) continue;
    ctx.beginPath();
    ctx.moveTo(cx - 58, yy); ctx.lineTo(cx - 24, yy);
    ctx.moveTo(cx + 24, yy); ctx.lineTo(cx + 58, yy);
    ctx.stroke();
  }
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 20, cy);
  ctx.moveTo(cx + 20, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 20);
  ctx.stroke();
  // Next-ring target diamond.
  if (ring && project) {
    const p = project([ring.x, ring.y, ring.z]);
    if (p) {
      const x = clamp(p[0], 60, w - 60), y = clamp(p[1], 120, h - 190);
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - 15); ctx.lineTo(x + 15, y); ctx.lineTo(x, y + 15); ctx.lineTo(x - 15, y);
      ctx.closePath(); ctx.stroke();
    }
  }

  // Bottom cluster: horizon + ring progress + throttle/lamps. Speed and
  // altitude live on the side tapes only — no duplicated gauges.
  const gw = 452, gx = w / 2 - gw / 2, gy = h - 128;
  panel(ctx, gx, gy, gw, 112, 16);
  horizon(ctx, gx + 62, gy + 52, 42, s.pitch, s.roll);
  // Ring progress pips: filled gold = threaded, pulsing = next, dim = ahead.
  text(ctx, 'RINGS', gx + 128, gy + 24, 11, TEAL, 'left', 800);
  for (let i = 0; i < 10; i++) {
    const px = gx + 128 + (i % 5) * 26, py = gy + 46 + Math.floor(i / 5) * 26;
    ctx.beginPath(); ctx.arc(px + 8, py, 8, 0, Math.PI * 2);
    if (i < s.nextRing) { ctx.fillStyle = GOLD; ctx.fill(); }
    else if (i === s.nextRing) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.4 + Math.sin(t * 6) * 0.8; ctx.stroke();
    } else { ctx.strokeStyle = 'rgba(220,235,230,0.35)'; ctx.lineWidth = 1.6; ctx.stroke(); }
  }
  const vsi = Math.round(s.vy * 197);
  text(ctx, `VSI ${vsi >= 0 ? '+' : ''}${vsi}`, gx + 128, gy + 100, 12,
    Math.abs(vsi) > 900 ? RED : TEAL, 'left', 800);
  // Throttle bar + lamps.
  const tx = gx + 238;
  text(ctx, 'THR', tx, gy + 24, 11, TEAL, 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(tx, gy + 34, 82, 12, 6); ctx.fill();
  ctx.fillStyle = s.throttle > 0.92 ? RED : GOLD;
  ctx.beginPath(); ctx.roundRect(tx, gy + 34, 82 * s.throttle, 12, 6); ctx.fill();
  const lamp = (x, y, on, label, col) => {
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = on ? col : 'rgba(255,255,255,0.16)';
    ctx.fill();
    if (on) { ctx.strokeStyle = col; ctx.stroke(); }
    text(ctx, label, x + 13, y, 12, on ? CREAM : 'rgba(220,235,230,0.55)', 'left', 700);
  };
  lamp(tx + 7, gy + 66, s.gear > 0.5, 'GEAR', '#7ee787');
  lamp(tx + 7, gy + 92, s.flaps > 0, `FLAP ${s.flaps}`, GOLD);
  // Fuel + hull: the sortie-decision gauges.
  const fx = gx + 348;
  const bar = (y, label, frac, col) => {
    text(ctx, label, fx, y, 11, TEAL, 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(fx, y + 8, 88, 10, 5); ctx.fill();
    ctx.fillStyle = frac < 0.2 ? RED : col;
    ctx.beginPath(); ctx.roundRect(fx, y + 8, 88 * clamp(frac, 0, 1), 10, 5); ctx.fill();
  };
  bar(gy + 18, `FUEL ${Math.round(s.fuel)}`, s.fuel / 100, TEAL);
  bar(gy + 58, `HULL ${Math.round(s.hull)}`, s.hull / 100, '#7ee787');
  text(ctx, `HDG ${String(headingDeg(s.yaw)).padStart(3, '0')}°`, gx + 66, gy + 104, 11, TEAL, 'center', 800);

  // Warnings + transient message.
  const warn = s.stall ? 'STALL — NOSE DOWN · ADD POWER'
    : s.terrainWarn ? 'TERRAIN — PULL UP' : null;
  if (warn && Math.sin(t * 9) > -0.25) {
    const ww = 420;
    ctx.beginPath(); ctx.roundRect(w / 2 - ww / 2, 118, ww, 40, 10);
    ctx.fillStyle = 'rgba(120,24,16,0.82)'; ctx.fill();
    ctx.strokeStyle = RED; ctx.stroke();
    text(ctx, warn, w / 2, 138, 17, '#ffe2d8', 'center', 800);
  } else if (s.message && s.messageT > 0) {
    text(ctx, s.message, w / 2, 138, 21, GOLD, 'center', 800);
  }
  if (s.onGround && s.speed < 4 && s.mode === 'fly') {
    text(ctx, 'W  throttle up ·  ↑ rotate at 65 kt ·  mouse or arrows steer',
      w / 2, h - 152, 16, CREAM, 'center', 700);
  }
}

/** Cockpit frame + full panel, drawn over the 3D view. */
export function drawCockpit(ctx, w, h, s, t) {
  const speedKt = s.speed * 1.944;
  const altFt = Math.max(0, s.pos[1] * 3.281);
  // Pillars + glareshield.
  ctx.fillStyle = '#14222c';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.075, 0); ctx.lineTo(w * 0.028, h * 0.72);
  ctx.lineTo(0, h * 0.78); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.925, 0); ctx.lineTo(w * 0.972, h * 0.72);
  ctx.lineTo(w, h * 0.78); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.055);
  ctx.quadraticCurveTo(w / 2, h * 0.115, 0, h * 0.055);
  ctx.closePath(); ctx.fill();
  // Panel.
  const py = h * 0.735;
  const g = ctx.createLinearGradient(0, py, 0, h);
  g.addColorStop(0, '#1d303c'); g.addColorStop(1, '#0d1a23');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, py + 26);
  ctx.quadraticCurveTo(w / 2, py - 34, w, py + 26);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, py + 26);
  ctx.quadraticCurveTo(w / 2, py - 34, w, py + 26);
  ctx.stroke();
  const cy = py + (h - py) * 0.52, r = Math.min(64, (h - py) * 0.36);
  horizon(ctx, w / 2, cy, r, s.pitch, s.roll);
  gauge(ctx, w / 2 - r * 2.5, cy, r * 0.92, speedKt / 240, 'AIRSPEED KT', String(Math.round(speedKt)));
  gauge(ctx, w / 2 + r * 2.5, cy, r * 0.92, altFt / 4000, 'ALT FT', String(Math.round(altFt)), GOLD);
  gauge(ctx, w / 2 - r * 4.6, cy, r * 0.8, headingDeg(s.yaw) / 360, 'HEADING',
    `${String(headingDeg(s.yaw)).padStart(3, '0')}°`, TEAL);
  gauge(ctx, w / 2 + r * 4.6, cy, r * 0.8, clamp(0.5 + s.vy / 30, 0, 1), 'VERT SPEED',
    `${s.vy >= 0 ? '+' : ''}${Math.round(s.vy * 197)}`, '#9fd4dd');
  // Annunciators.
  const lamp = (x, on, label, col) => {
    ctx.beginPath(); ctx.roundRect(x - 44, py + 14, 88, 26, 7);
    ctx.fillStyle = on ? col : 'rgba(255,255,255,0.08)'; ctx.fill();
    text(ctx, label, x, py + 27, 12.5, on ? '#14222c' : 'rgba(220,235,230,0.5)', 'center', 800);
  };
  lamp(w / 2 - 210, s.gear > 0.5, 'GEAR DOWN', '#7ee787');
  lamp(w / 2 - 108, s.flaps > 0, `FLAPS ${s.flaps}`, GOLD);
  lamp(w / 2 + 108, s.stall, 'STALL', RED);
  lamp(w / 2 + 210, s.throttle > 0.92, 'FULL POWER', GOLD);
  lamp(w / 2 - 312, s.fuel <= 18, `FUEL ${Math.round(s.fuel)}`, s.fuel <= 18 ? RED : TEAL);
  lamp(w / 2 + 312, s.hull < 60, `HULL ${Math.round(s.hull)}`, s.hull < 60 ? RED : '#7ee787');
  text(ctx, `${missionOf(s).name} · SCORE ${s.score.toLocaleString('en-US')}`,
    26, 34, 14, GOLD, 'left', 800);
  // Throttle quadrant.
  const qx = w - 92, qy = py + 52, qh = h - qy - 26;
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath(); ctx.roundRect(qx, qy, 26, qh, 12); ctx.fill();
  const knobY = qy + qh * (1 - s.throttle);
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.roundRect(qx - 9, knobY - 11, 44, 22, 9); ctx.fill();
  text(ctx, 'THR', qx + 13, qy - 16, 12, TEAL, 'center', 800);
  if (s.message && s.messageT > 0) text(ctx, s.message, w / 2, h * 0.2, 22, GOLD, 'center', 800);
  if (s.stall && Math.sin(t * 9) > -0.25) {
    text(ctx, 'STALL — NOSE DOWN · ADD POWER', w / 2, h * 0.15, 19, RED, 'center', 800);
  }
}

// ---- overlays ----------------------------------------------------------------

export function drawTitle(ctx, w, h, s) {
  const g = ctx.createLinearGradient(0, 0, w * 0.72, 0);
  g.addColorStop(0, 'rgba(6,18,28,0.82)');
  g.addColorStop(1, 'rgba(6,18,28,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const x = Math.max(48, w * 0.055);
  text(ctx, 'VESPER CAY · FIRST LIGHT', x, h * 0.17, 15, GOLD, 'left', 800);
  ctx.fillStyle = CREAM;
  ctx.font = `800 ${Math.min(96, w * 0.082)}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('Aurora Run', x - 3, h * 0.17 + 62);
  text(ctx, 'Ten gold rings around a dawn island. Thread them all,', x, h * 0.17 + 122, 19, 'rgba(240,238,228,0.92)', 'left', 600);
  text(ctx, 'then bring her home to runway 36.', x, h * 0.17 + 148, 19, 'rgba(240,238,228,0.92)', 'left', 600);
  const missionLine = Object.values(MISSIONS)
    .map((m) => `${m.key} ${m.name}${m.name === missionOf(s).name ? ' ●' : ''}`).join('   ');
  text(ctx, missionLine, x, h * 0.17 + 178, 15, TEAL, 'left', 800);
  text(ctx, missionOf(s).blurb, x, h * 0.17 + 202, 14, 'rgba(232,238,234,0.85)', 'left', 600);
  const rows = [
    ['W / S', 'throttle'], ['Mouse · ← → ↑ ↓', 'bank & pitch'],
    ['F', 'flaps'], ['G', 'gear'], ['C', 'chase / cockpit'],
    ['Space', 'boost'], ['B', 'air brake'], ['H', 'help · P pause · M mute'],
  ];
  rows.forEach(([k, v], i) => {
    const y = h * 0.47 + i * 27;
    text(ctx, k, x, y, 15, GOLD, 'left', 800);
    text(ctx, v, x + 178, y, 15, 'rgba(232,238,234,0.88)', 'left', 600);
  });
  // Fly button (hit rect returned to main).
  const bw = 250, bh = 56, bx = x, by = h * 0.47 + rows.length * 27 + 22;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14);
  ctx.fillStyle = GOLD; ctx.fill();
  text(ctx, '▶  FLY  (Enter)', bx + bw / 2, by + bh / 2 + 1, 20, '#22303a', 'center', 800);
  if (s.best > 0) {
    text(ctx, `Best score  ${s.best.toLocaleString('en-US')}`, bx + bw + 26, by + bh / 2, 16, TEAL, 'left', 700);
  }
  return { x: bx, y: by, w: bw, h: bh };
}

export function drawEnd(ctx, w, h, s) {
  ctx.fillStyle = 'rgba(6,18,28,0.55)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(560, w * 0.86), ph = 430;
  const px = w / 2 - pw / 2, py = h / 2 - ph / 2;
  panel(ctx, px, py, pw, ph, 20);
  const crashed = s.mode === 'crashed';
  text(ctx, crashed ? 'DOWN IN THE DAWN' : 'HOME BEFORE BREAKFAST',
    w / 2, py + 52, 15, crashed ? RED : GOLD, 'center', 800);
  ctx.fillStyle = CREAM;
  ctx.font = `800 44px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(crashed ? s.crashReason : s.landingGrade, w / 2, py + 102);
  const lines = [
    ['Rings threaded', `${s.ringsHit} / 10`],
    ['Ring points', s.ringPoints.toLocaleString('en-US')],
    ['Centre bonuses', s.centrePoints.toLocaleString('en-US')],
    ['Landing bonus', s.landingPoints.toLocaleString('en-US')],
    ['Time', fmtTime(s.time)],
    ['Best score', Math.max(s.best, s.score).toLocaleString('en-US')],
  ];
  lines.forEach(([k, v], i) => {
    const y = py + 168 + i * 34;
    text(ctx, k, px + 56, y, 16, 'rgba(232,238,234,0.85)', 'left', 600);
    text(ctx, v, px + pw - 56, y, 16, CREAM, 'right', 800);
  });
  ctx.strokeStyle = EDGE;
  ctx.beginPath(); ctx.moveTo(px + 56, py + 356); ctx.lineTo(px + pw - 56, py + 356); ctx.stroke();
  text(ctx, 'SCORE', px + 56, py + 388, 15, GOLD, 'left', 800);
  text(ctx, s.score.toLocaleString('en-US'), px + pw - 56, py + 388, 26, GOLD, 'right', 800);
  text(ctx, 'R — fly again', w / 2, py + ph + 34, 16, CREAM, 'center', 700);
}

export function drawHelp(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,18,28,0.62)';
  ctx.fillRect(0, 0, w, h);
  const pw = Math.min(620, w * 0.9), ph = 470;
  const px = w / 2 - pw / 2, py = h / 2 - ph / 2;
  panel(ctx, px, py, pw, ph, 20);
  text(ctx, 'HOW TO FLY THE RUN', w / 2, py + 46, 16, GOLD, 'center', 800);
  const lines = [
    'Throttle up with W. At about 65 kt pull ↑ (or mouse up) to rotate.',
    'Bank with ← → / A D or by moving the mouse; ↑ ↓ pitch the nose.',
    'Fly through the gold ring — dead centre pays the most. The arrow',
    'and diamond always point at the next ring; teal rings come later.',
    'Space boosts, B brakes. F cycles flaps, G raises / lowers the gear.',
    'Slow flight stalls: nose down, add power. Watch the terrain warning.',
    'After the Final Gate, line up on runway 36 from the south, gear',
    'down, flaps out, and touch down gently for the landing bonus.',
    'C switches chase / cockpit view. P pauses, M mutes, R restarts.',
  ];
  lines.forEach((l, i) => text(ctx, l, px + 48, py + 96 + i * 32, 16.5,
    'rgba(238,240,234,0.94)', 'left', 600));
  text(ctx, 'H or Esc — back to the sky', w / 2, py + ph - 38, 15, TEAL, 'center', 700);
}
