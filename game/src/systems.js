// Aurora Run — aircraft systems and sortie missions.
// Fuel burn, hull damage and three mission profiles turn one ring course
// into three different flights: a relaxed tour, a tight-fuel mail run and
// a gusty storm rescue that pays double if the airframe survives it.

export const MISSIONS = {
  ring: {
    key: '1', name: 'Ring Run', fuel: 100, mult: 1, wind: 1,
    blurb: 'Ten gold rings, full tanks, dawn calm.',
  },
  mail: {
    key: '2', name: 'Mail Run', fuel: 62, mult: 1.5, wind: 1.15,
    blurb: 'Island post aboard: short fuel, rings pay half as much again.',
  },
  storm: {
    key: '3', name: 'Storm Rescue', fuel: 85, mult: 2, wind: 2.6,
    blurb: 'A squall over the cay: hard gusts, double pay, mind the hull.',
  },
};

export function missionForKey(key) {
  for (const [id, m] of Object.entries(MISSIONS)) {
    if (m.key === key) return id;
  }
  return null;
}

export function missionOf(state) {
  return MISSIONS[state.mission] || MISSIONS.ring;
}

/** Fuel units burned per second at the current throttle / boost setting. */
export function fuelBurnPerSecond(state) {
  if (!state.started || state.onGround && state.throttle < 0.05) return 0;
  return 0.10 + state.throttle * 0.34 + (state.boost ? 0.55 : 0);
}

/**
 * Advance fuel and hull for one frame. Returns 'low-fuel' or 'flameout'
 * the first time each threshold is crossed, so main.js can warn once.
 */
export function stepSystems(state, dt) {
  const before = state.fuel;
  state.fuel = Math.max(0, state.fuel - fuelBurnPerSecond(state) * dt);
  if (before > 0 && state.fuel <= 0) return 'flameout';
  if (before > 18 && state.fuel <= 18) return 'low-fuel';
  return null;
}

/** Hull points lost on a touchdown of this sink rate and bank angle. */
export function touchdownDamage(vy, roll) {
  const sink = Math.max(0, -vy - 2.0);
  return Math.round(sink * sink * 1.6 + Math.abs(roll) * 22);
}

/** End-of-sortie bonus for bringing fuel and airframe home intact. */
export function systemsBonus(state) {
  return Math.round(state.fuel * 4 + state.hull * 3);
}
