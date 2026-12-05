import { IRON, MAX_Z } from './elements';

export const SAVE_KEY = 'element119.save.v1';
export const OFFLINE_CAP_SEC = 8 * 3600;
export const OFFLINE_RATE = 0.5;

export type UpgradeId = 'condenser' | 'nursery' | 'luminosity' | 'apprentice' | 'expand';

export interface State {
  v: 1;
  light: number;
  totalLight: number;
  size: number;
  board: number[]; // 0 = empty, otherwise atomic number
  upgrades: Record<UpgradeId, number>;
  discovered: number[]; // atomic numbers, in discovery order
  fusions: number;
  lastSeen: number;
  spawnClock: number;
  apprenticeClock: number;
  seen119: boolean;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  max: number;
  cost: (lvl: number) => number;
  describe: (lvl: number) => string;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'condenser',
    name: 'Hydrogen condenser',
    max: 25,
    cost: (l) => Math.ceil(10 * 1.55 ** l),
    describe: (l) => `Condenses an atom every ${spawnInterval(l).toFixed(1)}s`,
  },
  {
    id: 'luminosity',
    name: 'Luminosity',
    max: 60,
    cost: (l) => Math.ceil(25 * 1.7 ** l),
    describe: (l) => `+${Math.round(l * 30)}% light from every atom`,
  },
  {
    id: 'nursery',
    name: 'Stellar nursery',
    max: 15,
    cost: (l) => Math.ceil(60 * 2.1 ** l),
    describe: (l) => `New atoms average Z = ${spawnAverage(l).toFixed(2)}`,
  },
  {
    id: 'apprentice',
    name: 'Apprentice',
    max: 12,
    cost: (l) => Math.ceil(150 * 2.4 ** l),
    describe: (l) =>
      l === 0
        ? 'Hire an apprentice to fuse matching pairs (up to iron) on their own'
        : `Fuses a matching pair every ${apprenticeInterval(l).toFixed(1)}s`,
  },
  {
    id: 'expand',
    name: 'Larger crucible',
    max: 3,
    cost: (l) => Math.ceil(400 * 8 ** l),
    describe: (l) => `Board is ${5 + l}×${5 + l}`,
  },
];

export function spawnInterval(lvl: number): number {
  return Math.max(0.25, 4 * 0.85 ** lvl);
}
export function apprenticeInterval(lvl: number): number {
  return Math.max(0.5, 8 * 0.8 ** (lvl - 1));
}
export function spawnAverage(lvl: number): number {
  return 1 + lvl * 0.35;
}

export function newState(): State {
  return {
    v: 1,
    light: 0,
    totalLight: 0,
    size: 5,
    board: Array(25).fill(0),
    upgrades: { condenser: 0, nursery: 0, luminosity: 0, apprentice: 0, expand: 0 },
    discovered: [1],
    fusions: 0,
    lastSeen: Date.now(),
    spawnClock: 0,
    apprenticeClock: 0,
    seen119: false,
  };
}

/** Light per second produced by a single atom. */
export function atomRate(z: number, s: State): number {
  return 0.05 * z ** 1.35 * (1 + 0.3 * s.upgrades.luminosity);
}

export function totalRate(s: State): number {
  let r = 0;
  for (const z of s.board) if (z) r += atomRate(z, s);
  return r;
}

/** Light gained (positive) or spent (negative) by fusing into element z. */
export function fusionDelta(z: number): number {
  if (z <= IRON) return z;
  return -Math.ceil(4 * (z - IRON) ** 1.7);
}

export function discoveryBonus(z: number): number {
  return z * z;
}

export type FuseResult =
  | { ok: true; z: number; delta: number; discovered: boolean }
  | { ok: false; reason: 'beyond' | '119' | 'cost'; z: number; need?: number };

export function canFuse(a: number, b: number, s: State): FuseResult | null {
  if (!a || !b) return null;
  const z = a + b;
  if (z === MAX_Z + 1) return { ok: false, reason: '119', z };
  if (z > MAX_Z) return { ok: false, reason: 'beyond', z };
  const delta = fusionDelta(z);
  if (delta < 0 && s.light < -delta) return { ok: false, reason: 'cost', z, need: -delta };
  return { ok: true, z, delta, discovered: !s.discovered.includes(z) };
}

export function fuse(s: State, from: number, to: number): FuseResult | null {
  const res = canFuse(s.board[from], s.board[to], s);
  if (!res) return null;
  if (!res.ok) {
    if (res.reason === '119') s.seen119 = true;
    return res;
  }
  s.board[from] = 0;
  s.board[to] = res.z;
  s.fusions++;
  addLight(s, res.delta);
  if (res.discovered) {
    s.discovered.push(res.z);
    addLight(s, discoveryBonus(res.z));
  }
  return res;
}

export function addLight(s: State, n: number) {
  s.light += n;
  if (n > 0) s.totalLight += n;
}

export function spawnZ(s: State): number {
  const avg = spawnAverage(s.upgrades.nursery);
  const base = Math.floor(avg);
  return base + (Math.random() < avg - base ? 1 : 0);
}

/** Put one new atom on a random empty cell. Returns the cell index, or -1 if full. */
export function spawn(s: State): number {
  const empty: number[] = [];
  s.board.forEach((z, i) => z || empty.push(i));
  if (!empty.length) return -1;
  const i = empty[Math.floor(Math.random() * empty.length)];
  const z = spawnZ(s);
  s.board[i] = z;
  if (!s.discovered.includes(z)) s.discovered.push(z);
  return i;
}

/** Apprentice: fuse the lightest matching pair whose product is free (<= iron). */
export function apprenticeStep(s: State): [number, number] | null {
  const byZ = new Map<number, number[]>();
  s.board.forEach((z, i) => {
    if (z && z * 2 <= IRON) {
      const list = byZ.get(z) ?? [];
      list.push(i);
      byZ.set(z, list);
    }
  });
  const zs = [...byZ.keys()].sort((a, b) => a - b);
  for (const z of zs) {
    const cells = byZ.get(z)!;
    if (cells.length >= 2) {
      fuse(s, cells[0], cells[1]);
      return [cells[0], cells[1]];
    }
  }
  return null;
}

export function buy(s: State, id: UpgradeId): boolean {
  const def = UPGRADES.find((u) => u.id === id)!;
  const lvl = s.upgrades[id];
  if (lvl >= def.max) return false;
  const cost = def.cost(lvl);
  if (s.light < cost) return false;
  s.light -= cost;
  s.upgrades[id] = lvl + 1;
  if (id === 'expand') resize(s, 5 + s.upgrades.expand);
  return true;
}

function resize(s: State, size: number) {
  const old = s.board;
  const oldSize = s.size;
  const board = Array(size * size).fill(0);
  for (let r = 0; r < oldSize; r++)
    for (let c = 0; c < oldSize; c++) board[r * size + c] = old[r * oldSize + c];
  s.board = board;
  s.size = size;
}

/** Advance the simulation by dt seconds. Returns cells that changed by automation. */
export function tick(s: State, dt: number): { spawned: number[]; apprenticed: number[] } {
  const spawned: number[] = [];
  const apprenticed: number[] = [];
  addLight(s, totalRate(s) * dt);

  s.spawnClock += dt;
  const interval = spawnInterval(s.upgrades.condenser);
  while (s.spawnClock >= interval) {
    s.spawnClock -= interval;
    const i = spawn(s);
    if (i < 0) {
      s.spawnClock = 0;
      break;
    }
    spawned.push(i);
  }

  if (s.upgrades.apprentice > 0) {
    s.apprenticeClock += dt;
    const ai = apprenticeInterval(s.upgrades.apprentice);
    while (s.apprenticeClock >= ai) {
      s.apprenticeClock -= ai;
      const pair = apprenticeStep(s);
      if (!pair) {
        s.apprenticeClock = 0;
        break;
      }
      apprenticed.push(pair[1]);
    }
  }
  return { spawned, apprenticed };
}

export function save(s: State) {
  s.lastSeen = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}

export function load(): { state: State; offlineGain: number; offlineSec: number } {
  let state = newState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) state = { ...newState(), ...JSON.parse(raw) };
  } catch {
    /* corrupt save: start fresh */
  }
  const offlineSec = Math.min(OFFLINE_CAP_SEC, Math.max(0, (Date.now() - state.lastSeen) / 1000));
  const offlineGain = offlineSec > 30 ? totalRate(state) * offlineSec * OFFLINE_RATE : 0;
  if (offlineGain) addLight(state, offlineGain);
  state.lastSeen = Date.now();
  return { state, offlineGain, offlineSec };
}
