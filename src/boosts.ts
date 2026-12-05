import { addLight, flareMultiplier, spawn, totalRate, type State } from './game';

/**
 * Boosts ("rituals") are optional, time-limited rewards.
 *
 * Rituals are NOT part of normal play. They only appear when a BoostSource is set:
 *  - DevSource: enabled by opening the game with ?dev=1 (remembered; ?dev=0 turns it off).
 *    Free and ignores cooldowns, for testing.
 *  - A rewarded-ad source, if ads are ever added: write a source whose `earn` shows the
 *    ad and resolves true only when the player finished it, then pass it to setBoostSource().
 */
export type BoostId = 'flare' | 'wind' | 'dilation';

export interface BoostDef {
  id: BoostId;
  name: string;
  effect: string;
  cooldownMs: number;
  durationMs?: number; // timed boosts only
  /** Instant effect, run once when claimed. Returns a message for the player. */
  apply?: (s: State) => string;
}

const MIN = 60_000;

export const BOOSTS: BoostDef[] = [
  {
    id: 'flare',
    name: 'Solar flare',
    effect: '2× light for 15 minutes',
    cooldownMs: 60 * MIN,
    durationMs: 15 * MIN,
  },
  {
    id: 'wind',
    name: 'Stellar wind',
    effect: 'Fill every empty cell with atoms',
    cooldownMs: 20 * MIN,
    apply: (s) => {
      let n = 0;
      while (spawn(s) >= 0) n++;
      return `Stellar wind sweeps ${n} atom${n === 1 ? '' : 's'} into the crucible.`;
    },
  },
  {
    id: 'dilation',
    name: 'Time dilation',
    effect: 'Instantly gain 10 minutes of light',
    cooldownMs: 120 * MIN,
    apply: (s) => {
      const gain = (totalRate(s) / flareMultiplier(s)) * 10 * 60; // flare doesn't stack
      addLight(s, gain);
      return `Time folds. You gather ${Math.floor(gain).toLocaleString()} light.`;
    },
  },
];

export interface BoostState {
  readyAt: Partial<Record<BoostId, number>>; // epoch ms when the boost can be claimed again
  activeUntil: Partial<Record<BoostId, number>>; // epoch ms when a timed boost ends
}

export function newBoostState(): BoostState {
  return { readyAt: {}, activeUntil: {} };
}

export interface BoostSource {
  /** Human label for the claim button, e.g. "Perform" or "Watch ad". */
  label: string;
  /** Skip cooldowns (dev only). */
  ignoreCooldown?: boolean;
  /** Resolve true if the player earned the boost. */
  earn(boost: BoostDef): Promise<boolean>;
}

export const DevSource: BoostSource = {
  label: 'Dev: claim',
  ignoreCooldown: true,
  earn: async () => true,
};

let source: BoostSource | null = null;
export function setBoostSource(src: BoostSource | null) {
  source = src;
}
export function boostSource(): BoostSource | null {
  return source;
}

const DEV_KEY = 'element119.dev';
/** Read ?dev=1 / ?dev=0 from the URL, remember it, and install the dev source if on. */
export function initDevMode(): boolean {
  const flag = new URLSearchParams(location.search).get('dev');
  if (flag === '1') localStorage.setItem(DEV_KEY, '1');
  if (flag === '0') localStorage.removeItem(DEV_KEY);
  const on = localStorage.getItem(DEV_KEY) === '1';
  if (on) setBoostSource(DevSource);
  return on;
}

export function isActive(b: BoostState, id: BoostId, now = Date.now()): boolean {
  return (b.activeUntil[id] ?? 0) > now;
}

export function readyIn(b: BoostState, id: BoostId, now = Date.now()): number {
  return Math.max(0, (b.readyAt[id] ?? 0) - now);
}

/** Try to claim a boost. Returns a message for the player, or null if it was not claimed. */
export async function claim(s: State, id: BoostId): Promise<string | null> {
  const def = BOOSTS.find((d) => d.id === id)!;
  if (!source) return null;
  if (!source.ignoreCooldown && readyIn(s.boosts, id) > 0) return null;
  if (!(await source.earn(def))) return null;
  const now = Date.now();
  s.boosts.readyAt[id] = now + def.cooldownMs;
  if (def.durationMs) {
    s.boosts.activeUntil[id] = now + def.durationMs;
    return `${def.name}! ${def.effect}.`;
  }
  return def.apply ? def.apply(s) : def.name;
}
