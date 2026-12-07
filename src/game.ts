import { IRON, MAX_Z, nameZ } from './elements';
import type { BoostState } from './boosts';
import { drawOmen, omen as omenDef, type Omen, type OmenId } from './omens';
import {
  newAlembic, compoundLightBonus, perkMul, essenceRate, essenceMultiplier, addEssence, shelve, distillInterval, keptLevels, type AlembicState,
} from './chemistry';

export const SAVE_KEY = 'element119.save.v1';
export const OFFLINE_CAP_SEC = 8 * 3600;
export const OFFLINE_RATE = 0.1;

export interface Stage {
  name: string;
  ceiling: number; // heaviest element this stage can forge
  cost: number; // light to ignite this stage
  fuel: number; // element burned (all of it on the board) to ignite this stage
  blurb: string;
}

/** Each stage raises the heaviest element fusion can reach, loosely following real nucleosynthesis. */
export const STAGES: Stage[] = [
  { name: 'Hydrogen burning', ceiling: 2, cost: 0, fuel: 1, blurb: 'A young star. Hydrogen (1) fuses into helium (2) and nothing more.' },
  { name: 'Helium burning', ceiling: 7, cost: 50, fuel: 2, blurb: 'The core contracts and heats. Helium (2) fuses into lithium (3) through nitrogen (7).' },
  { name: 'Carbon burning', ceiling: 11, cost: 8000, fuel: 6, blurb: 'Carbon (6) ignites, forging oxygen (8), fluorine (9), neon (10) and sodium (11).' },
  { name: 'Oxygen burning', ceiling: 17, cost: 2e5, fuel: 8, blurb: 'Oxygen (8) burns into magnesium (12) through chlorine (17).' },
  { name: 'Silicon burning', ceiling: 26, cost: 3e6, fuel: 14, blurb: 'The last days of a massive star. Everything burns down to iron (26).' },
  { name: 'Weak s-process', ceiling: 40, cost: 3e7, fuel: 26, blurb: 'Neutrons leak into the dying core and iron (26) slowly swells into heavier nuclei, up to zirconium (40).' },
  { name: 'Main s-process', ceiling: 83, cost: 3e8, fuel: 26, blurb: 'Inside a swollen red giant, heavy elements build up one neutron at a time, all the way to bismuth (83).' },
  { name: 'Rapid neutron capture', ceiling: 92, cost: 3e9, fuel: 26, blurb: 'In a collapsing core, neutrons flood in faster than nuclei can decay, forging thorium (90) and uranium (92).' },
  { name: 'Neutron star merger', ceiling: 100, cost: 3e10, fuel: 92, blurb: 'Two dead stars collide and spray the heaviest natural matter across space.' },
  { name: 'Particle accelerator', ceiling: 118, cost: 3e11, fuel: 82, blurb: 'No star makes these. People do, a few atoms at a time.' },
];

export type UpgradeId = 'condenser' | 'nursery' | 'luminosity' | 'apprentice' | 'expand';

export interface State {
  v: 1;
  light: number;
  totalLight: number;
  size: number;
  board: number[]; // 0 = empty, otherwise atomic number
  upgrades: Record<UpgradeId, number>;
  discovered: number[]; // Grimoire: every element ever made, kept across supernovae
  runFound: number[]; // elements made in this run (gates stages, resets on supernova)
  stardust: number; // prestige currency from supernovae
  supernovae: number;
  fusions: number;
  lastSeen: number;
  spawnClock: number;
  paused: boolean; // condenser paused by the player
  apprenticeClock: number;
  apprenticePaused: boolean;
  apprenticeMax: number; // apprentice only fuses into elements up to this Z
  apprenticeFocus: ApprenticeFocus;
  pureHydrogen: boolean; // condenser ignores the nursery and makes only hydrogen
  seen119: boolean;
  stage: number;
  boosts: BoostState;
  alembic: AlembicState; // layer 1, revealed by the first Calcination and kept through it
  nurseryV2?: boolean; // nursery levels now add one element each; older saves are halved on load
  omen: OmenId | null; // this star's omen (none before the first Calcination)
  order: StageOrder | null; // optional goal offered while waiting on light for the next ignition
  orderClock: number; // seconds until the next order is offered
}

export type OrderKind = 'hold' | 'release' | 'forge';
export interface StageOrder {
  kind: OrderKind;
  z: number;
  n: number; // atoms to hold, release or forge
  need: number; // hold: seconds; release/forge: count (= n)
  progress: number;
  reward: number;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  max: number;
  cost: (lvl: number) => number;
  blurb: string; // what the upgrade does
  /** Short effect at a level, shown as "now → next". Empty when the level does nothing yet. */
  effect: (lvl: number) => string;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'condenser',
    name: 'Hydrogen condenser',
    max: 22,
    cost: (l) => Math.ceil(10 * 2.3 ** l),
    blurb: 'Condenses a new atom into the crucible',
    effect: (l) => `every ${spawnInterval(l).toFixed(1)}s`,
  },
  {
    id: 'luminosity',
    name: 'Luminosity',
    max: 60,
    cost: (l) => Math.ceil(30 * 2.2 ** l),
    blurb: 'More light from every atom',
    effect: (l) => `+${Math.round(l * 20)}% light`,
  },
  {
    id: 'nursery',
    name: 'Stellar nursery',
    max: 6,
    cost: (l) => Math.ceil(150 * 9 ** l),
    blurb: 'Condense heavier atoms alongside hydrogen, evenly mixed',
    effect: (l) => (l ? `H (1) to ${nameZ(spawnMax(l))}` : 'hydrogen (1) only'),
  },
  {
    id: 'apprentice',
    name: 'Apprentice',
    max: 18,
    cost: (l) => Math.ceil(300 * 2.8 ** l),
    blurb: 'Fuses pairs up to iron (26) on their own. Focus setting at Lv 3, unequal pairs at Lv 5',
    effect: (l) =>
      l === 0
        ? ''
        : `${l >= UNEQUAL_LEVEL ? 'any pair' : 'matching pairs'} every ${apprenticeInterval(l).toFixed(1)}s${l === FOCUS_LEVEL ? ', learns Focus' : ''}`,
  },
  {
    id: 'expand',
    name: 'Larger crucible',
    max: 3,
    cost: (l) => Math.ceil(2000 * 10 ** l),
    blurb: 'More room on the crucible board',
    effect: (l) => `${5 + l}×${5 + l}`,
  },
];

/** Seconds between condensed atoms right now, after this star's omen. */
export function condenserInterval(s: State): number {
  return spawnInterval(s.upgrades.condenser) * (currentOmen(s)?.spawnInterval ?? 1) * perkMul(s.alembic, 'condenser');
}
export function spawnInterval(lvl: number): number {
  return Math.max(0.5, 4 * 0.9 ** lvl);
}
export function apprenticeInterval(lvl: number): number {
  return Math.max(2, 30 * 0.85 ** (lvl - 1));
}
/** Heaviest atom the nursery can condense. Each level adds one element. Spawns are spread evenly from H up to this. */
export function spawnMax(lvl: number): number {
  return 1 + lvl;
}

export function newState(): State {
  return {
    v: 1,
    light: 10,
    totalLight: 0,
    size: 5,
    board: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    upgrades: { condenser: 0, nursery: 0, luminosity: 0, apprentice: 0, expand: 0 },
    discovered: [1],
    runFound: [1],
    stardust: 0,
    supernovae: 0,
    fusions: 0,
    lastSeen: Date.now(),
    spawnClock: 0,
    paused: false,
    apprenticeClock: 0,
    apprenticePaused: false,
    apprenticeMax: IRON,
    apprenticeFocus: 'lightest',
    pureHydrogen: false,
    seen119: false,
    stage: 0,
    boosts: { readyAt: {}, activeUntil: {} },
    alembic: newAlembic(),
    nurseryV2: true,
    omen: null,
    order: null,
    orderClock: ORDER_FIRST_DELAY,
  };
}

/** Every element recorded in the Grimoire adds 5% to all light. */
export function grimoireBonus(s: State): number {
  return 1 + 0.05 * s.discovered.length;
}

/** Each stardust adds 2% to all light, permanently. */
export function stardustBonus(s: State): number {
  return 1 + 0.02 * s.stardust;
}

/** This star's omen, if any. */
export function currentOmen(s: State): Omen | undefined {
  return omenDef(s.omen);
}

/** Light per second produced by a single atom. */
export function atomRate(z: number, s: State): number {
  return (currentOmen(s)?.light?.(z) ?? 1) * 0.05 * z ** 2 * (1 + 0.2 * s.upgrades.luminosity) * grimoireBonus(s) * stardustBonus(s) * compoundLightBonus(s.alembic) * perkMul(s.alembic, 'light') * (z >= IRON ? perkMul(s.alembic, 'heavyLight') : 1) * flareMultiplier(s);
}

/** Solar flare boost doubles all light while active. */
export function flareMultiplier(s: State, now = Date.now()): number {
  return (s.boosts?.activeUntil.flare ?? 0) > now ? 2 : 1;
}

export function totalRate(s: State): number {
  let r = 0;
  for (const z of s.board) if (z) r += atomRate(z, s);
  return r;
}

/**
 * Light it costs to fuse into element z. Every fusion costs light, heavier results cost more,
 * and past iron the cost climbs steeply, as in real stars.
 */
export function fusionCost(z: number): number {
  const base = 0.6 * z ** 1.5;
  const pastIron = z > IRON ? 8 * (z - IRON) ** 1.8 : 0;
  return Math.ceil(base + pastIron);
}

/** Two nuclei fuse only if the smaller is at least half the size of the larger. */
export function balanced(a: number, b: number): boolean {
  return Math.min(a, b) * 2 >= Math.max(a, b);
}

export function ceiling(s: State): number {
  return STAGES[s.stage].ceiling;
}

/** Elements up to the current ceiling that have not been discovered yet. */
export function missingForNextStage(s: State): number[] {
  const found = new Set(s.runFound);
  const out: number[] = [];
  for (let z = 1; z <= ceiling(s); z++) if (!found.has(z)) out.push(z);
  return out;
}

/** The element burned to ignite the next stage (helium for helium burning, and so on). */
export function fuelZ(s: State): number {
  return STAGES[s.stage + 1]?.fuel ?? 0;
}

export function fuelCount(s: State): number {
  const f = fuelZ(s);
  return s.board.filter((z) => z === f).length;
}

/** Light to ignite the next stage, after this star's omen. */
export function igniteCost(s: State): number {
  const next = STAGES[s.stage + 1];
  return next ? Math.ceil(next.cost * (currentOmen(s)?.igniteCost ?? 1) * perkMul(s.alembic, 'ignite')) : Infinity;
}

// ---------- stage orders ----------
export const ORDER_FIRST_DELAY = 20; // seconds of waiting before the first order of a stage
export const ORDER_COOLDOWN = 150; // seconds between orders
export const ORDER_HOLD_SEC = 30;

/** Everything up to the stage cap is forged and only light stands between you and the next ignition. */
export function waitingOnLight(s: State): boolean {
  return !!STAGES[s.stage + 1] && !missingForNextStage(s).length && s.light < igniteCost(s);
}

export function makeOrder(s: State, rand = Math.random): StageOrder {
  const cap = ceiling(s);
  const lo = Math.max(2, cap - 6);
  const pick = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const kinds: OrderKind[] = ['hold', 'release', 'forge'];
  const kind = kinds[Math.floor(rand() * kinds.length)];
  const reward = Math.ceil(igniteCost(s) * 0.1);
  if (kind === 'hold') return { kind, z: pick(lo, Math.max(lo, cap - 1)), n: 3, need: ORDER_HOLD_SEC, progress: 0, reward };
  if (kind === 'release') {
    // release something the board actually has, so the order can be done right away
    const present = [...new Set(s.board.filter((z) => z && z !== fuelZ(s)))];
    const z = present.length ? present[Math.floor(rand() * present.length)] : 1;
    return { kind, z, n: 4, need: 4, progress: 0, reward };
  }
  return { kind, z: pick(Math.max(3, lo), cap), n: 3, need: 3, progress: 0, reward };
}

export function orderText(o: StageOrder): string {
  const e = nameZ(o.z);
  return o.kind === 'hold'
    ? `Hold ${o.n} ${e} on the board at once for ${o.need}s`
    : o.kind === 'release' ? `Release ${o.n} ${e}`
    : `Forge ${o.n} ${e}`;
}

/** Ignite the next stage: needs light and at least one fuel atom, and burns every fuel atom on the board. */
export function ignite(s: State): number {
  const next = STAGES[s.stage + 1];
  const fuel = fuelCount(s);
  if (!next || missingForNextStage(s).length || s.light < igniteCost(s) || fuel < 1) return 0;
  const f = fuelZ(s);
  s.board = s.board.map((z) => (z === f ? 0 : z));
  s.light -= igniteCost(s);
  s.stage++;
  s.order = null;
  s.orderClock = ORDER_FIRST_DELAY;
  return fuel;
}

export function discoveryBonus(z: number, s: State): number {
  return 3 * z * (currentOmen(s)?.discovery ?? 1) * perkMul(s.alembic, 'discovery');
}

export type FuseResult =
  | { ok: true; z: number; cost: number; discovered: boolean; firstEver: boolean }
  | { ok: false; reason: 'beyond' | '119' | 'cost' | 'balance' | 'stage'; z: number; need?: number };

export function canFuse(a: number, b: number, s: State): FuseResult | null {
  if (!a || !b) return null;
  const z = a + b;
  if (z === MAX_Z + 1) return { ok: false, reason: '119', z };
  if (z > MAX_Z) return { ok: false, reason: 'beyond', z };
  if (!balanced(a, b)) return { ok: false, reason: 'balance', z };
  if (z > ceiling(s)) return { ok: false, reason: 'stage', z };
  const o = currentOmen(s);
  const cost = o?.firstFusionFree && !s.runFound.includes(z) ? 0 : Math.ceil(fusionCost(z) * (o?.fusionCost ?? 1) * perkMul(s.alembic, 'fusionCost'));
  if (s.light < cost) return { ok: false, reason: 'cost', z, need: cost };
  return { ok: true, z, cost, discovered: !s.runFound.includes(z), firstEver: !s.discovered.includes(z) };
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
  if (s.order?.kind === 'forge' && s.order.z === res.z) s.order.progress++;
  s.light -= res.cost;
  if (res.discovered) {
    s.runFound.push(res.z);
    addLight(s, discoveryBonus(res.z, s));
  }
  if (res.firstEver) s.discovered.push(res.z);
  return res;
}

/** Light returned by releasing (discarding) an atom: about 20 seconds of its output. */
export function releaseValue(z: number, s: State): number {
  return atomRate(z, s) * 20 * (currentOmen(s)?.release ?? 1) * perkMul(s.alembic, 'release');
}

export function release(s: State, i: number): number {
  const z = s.board[i];
  if (!z) return 0;
  s.board[i] = 0;
  if (s.order?.kind === 'release' && s.order.z === z) s.order.progress++;
  const v = releaseValue(z, s);
  addLight(s, v);
  return v;
}

export function addLight(s: State, n: number) {
  s.light += n;
  if (n > 0) s.totalLight += n;
}

export function spawnZ(s: State): number {
  if (s.pureHydrogen) return 1;
  // the current stage also limits what can condense; spread evenly over what's allowed
  const z = 1 + Math.floor(Math.random() * Math.min(ceiling(s), spawnMax(s.upgrades.nursery)));
  // an omen may nudge half of all atoms one step heavier (never all, so hydrogen still comes)
  const shift = Math.random() < 0.5 ? (currentOmen(s)?.spawnShift ?? 0) : 0;
  return Math.min(ceiling(s), z + shift);
}

/** Put one new atom on a random empty cell. Returns the cell index, or -1 if full. */
export function spawn(s: State): number {
  const empty: number[] = [];
  s.board.forEach((z, i) => z || empty.push(i));
  if (!empty.length) return -1;
  const i = empty[Math.floor(Math.random() * empty.length)];
  const z = spawnZ(s);
  s.board[i] = z;
  if (!s.runFound.includes(z)) s.runFound.push(z);
  if (!s.discovered.includes(z)) s.discovered.push(z);
  return i;
}

/** Apprentice: fuse the lightest matching pair whose product is free (<= iron). */
export type ApprenticeFocus = 'lightest' | 'build' | 'missing';
export const FOCUS_LEVEL = 3; // apprentice level that unlocks the Focus setting
export const UNEQUAL_LEVEL = 5; // apprentice level that unlocks fusing unequal pairs

/**
 * Apprentice: pick one affordable fusion within the stage limit (never past iron or the
 * player's cap) and do it. Early apprentices only fuse identical pairs, lightest first.
 */
export function apprenticeStep(s: State): [number, number] | null {
  const lvl = s.upgrades.apprentice;
  const cap = Math.min(IRON, ceiling(s), s.apprenticeMax);
  const focus: ApprenticeFocus = lvl >= FOCUS_LEVEL ? s.apprenticeFocus : 'lightest';
  const runFound = new Set(s.runFound);
  let best: { i: number; j: number; score: number } | null = null;
  for (let i = 0; i < s.board.length; i++) {
    const a = s.board[i];
    if (!a) continue;
    for (let j = i + 1; j < s.board.length; j++) {
      const b = s.board[j];
      if (!b || a + b > cap) continue;
      if (a !== b && lvl < UNEQUAL_LEVEL) continue;
      const res = canFuse(a, b, s);
      if (!res?.ok) continue;
      const z = a + b;
      const score =
        focus === 'lightest' ? -z
        : focus === 'build' ? z
        : (runFound.has(z) ? 0 : 1000) - z; // missing: new elements first, then lightest
      if (!best || score > best.score) best = { i, j, score };
    }
  }
  if (!best) return null;
  // fuse the lighter atom into the heavier one's cell
  const [from, to] = s.board[best.i] <= s.board[best.j] ? [best.i, best.j] : [best.j, best.i];
  const res = fuse(s, from, to);
  return res?.ok ? [from, to] : null;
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

// ---------- prestige: supernova ----------
export const SUPERNOVA_STAGE = 4; // silicon burning
export const SUPERNOVA_Z = IRON;

/** A supernova is possible once every element up to iron has been forged this run. */
export function canSupernova(s: State): boolean {
  if (s.stage < SUPERNOVA_STAGE) return false;
  for (let z = 1; z <= SUPERNOVA_Z; z++) if (!s.runFound.includes(z)) return false;
  return true;
}

/** Stardust earned now: one per element forged this run, so pushing past iron pays more. */
/** Prima materia an element is worth at Calcination: heavier elements are worth more. */
export function primaFor(z: number): number {
  return z <= IRON ? 1 : z <= 40 ? 3 : 6;
}

/** Prima materia earned now: summed over every element forged this run, so pushing past iron pays more. */
export function stardustFor(s: State): number {
  const base = s.runFound.filter((z) => z <= MAX_Z).reduce((a, z) => a + primaFor(z), 0);
  return Math.floor(base * perkMul(s.alembic, 'prima'));
}

/** Explode the star: reset the run, keep the Grimoire, stardust and settings. Returns stardust gained. */
export function supernova(s: State): number {
  if (!canSupernova(s)) return 0;
  const gain = stardustFor(s);
  const prev = { ...s.upgrades };
  const fresh = newState();
  Object.assign(s, {
    ...fresh,
    discovered: s.discovered,
    stardust: s.stardust + gain,
    supernovae: s.supernovae + 1,
    boosts: s.boosts,
    apprenticePaused: s.apprenticePaused,
    apprenticeMax: s.apprenticeMax,
    apprenticeFocus: s.apprenticeFocus,
    pureHydrogen: s.pureHydrogen,
    alembic: s.alembic,
    omen: drawOmen(s.omen),
  });
  const kept = keptLevels(s.alembic.upgrades.craft);
  s.upgrades.condenser = Math.min(kept, prev.condenser);
  s.upgrades.apprentice = Math.min(kept, prev.apprentice);
  return gain;
}

/** Each prima materia also adds 1% to essence, so Calcinating again feeds the Alembic. */
export function primaEssenceBonus(s: State): number {
  return 1 + 0.01 * s.stardust;
}

export function alembicRate(s: State): number {
  return essenceRate(s.alembic, primaEssenceBonus(s));
}

/** Everything that multiplies a compound's base essence. */
export function alembicMultiplier(s: State): number {
  return essenceMultiplier(s.alembic) * primaEssenceBonus(s);
}

/** The Alembic (layer 1) appears after the first Calcination. */
export function alembicUnlocked(s: State): boolean {
  return s.supernovae > 0;
}

/** Send a crucible atom to the Alembic's shelf instead of releasing it as light. */
export function distill(s: State, i: number): number {
  const z = s.board[i];
  if (!z || !alembicUnlocked(s)) return 0;
  s.board[i] = 0;
  shelve(s.alembic, z);
  return z;
}

/** True when any automation the player owns is paused. */
export function anyPaused(s: State): boolean {
  const a = s.alembic.upgrades;
  return (
    s.paused ||
    (s.upgrades.apprentice > 0 && s.apprenticePaused) ||
    (a.distiller > 0 && s.alembic.distillerPaused) ||
    (a.bellows > 0 && s.alembic.bellowsPaused)
  );
}

export function setAllPaused(s: State, paused: boolean) {
  s.paused = paused;
  s.apprenticePaused = paused;
  s.alembic.distillerPaused = paused;
  s.alembic.bellowsPaused = paused;
}

/** Advance the simulation by dt seconds. Returns cells that changed by automation. */
export function tick(s: State, dt: number): { spawned: number[]; apprenticed: number[]; distilled: number[]; ignited: boolean; orderDone: StageOrder | null } {
  const spawned: number[] = [];
  const apprenticed: number[] = [];
  const distilled: number[] = [];
  let ignited = false;
  addLight(s, totalRate(s) * dt);
  const a = s.alembic;
  addEssence(a, alembicRate(s) * dt);

  if (!s.paused) s.spawnClock += dt;
  const interval = condenserInterval(s);
  while (s.spawnClock >= interval) {
    s.spawnClock -= interval;
    const i = spawn(s);
    if (i < 0) {
      s.spawnClock = 0;
      break;
    }
    spawned.push(i);
  }

  if (s.upgrades.apprentice > 0 && !s.apprenticePaused && !currentOmen(s)?.apprenticeRests) {
    s.apprenticeClock += dt;
    const ai = apprenticeInterval(s.upgrades.apprentice) * perkMul(a, 'apprentice');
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

  if (a.upgrades.distiller > 0 && !a.distillerPaused) {
    a.distillClock += dt;
    const di = distillInterval(a.upgrades.distiller) * perkMul(a, 'distiller');
    while (a.distillClock >= di) {
      a.distillClock -= di;
      const i = s.board.indexOf(a.distillZ);
      if (i < 0) {
        a.distillClock = 0;
        break;
      }
      distill(s, i);
      distilled.push(i);
    }
  }

  if (a.upgrades.bellows > 0 && !a.bellowsPaused && ignite(s)) ignited = true;

  // stage orders
  let orderDone: StageOrder | null = null;
  if (!s.order) {
    if (waitingOnLight(s)) {
      s.orderClock -= dt;
      if (s.orderClock <= 0) s.order = makeOrder(s);
    }
  } else {
    const o = s.order;
    if (o.kind === 'hold') o.progress = s.board.filter((z) => z === o.z).length >= o.n ? o.progress + dt : 0;
    if (o.progress >= o.need) {
      addLight(s, o.reward);
      orderDone = o;
      s.order = null;
      s.orderClock = ORDER_COOLDOWN;
    }
  }
  return { spawned, apprenticed, distilled, ignited, orderDone };
}

export function save(s: State) {
  s.lastSeen = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}

export function load(): { state: State; offlineGain: number; offlineSec: number; offlineEssence: number } {
  let state = newState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      state = { ...newState(), ...saved };
      const fresh = newAlembic();
      if (!saved.nurseryV2) state.upgrades.nursery = Math.ceil((saved.upgrades?.nursery ?? 0) / 2);
      state.alembic = { ...fresh, ...saved.alembic, upgrades: { ...fresh.upgrades, ...saved.alembic?.upgrades } };
      if (!saved.runFound) state.runFound = [...state.discovered]; // saves from before supernovae
    }
  } catch {
    /* corrupt save: start fresh */
  }
  const offlineSec = Math.min(OFFLINE_CAP_SEC, Math.max(0, (Date.now() - state.lastSeen) / 1000));
  const offlineGain = offlineSec > 30 ? (totalRate(state) / flareMultiplier(state)) * offlineSec * OFFLINE_RATE * (currentOmen(state)?.offline ?? 1) * perkMul(state.alembic, 'offline') : 0;
  if (offlineGain) addLight(state, offlineGain);
  const offlineEssence = offlineSec > 30 ? alembicRate(state) * offlineSec * OFFLINE_RATE : 0;
  if (offlineEssence) addEssence(state.alembic, offlineEssence);
  state.lastSeen = Date.now();
  return { state, offlineGain, offlineSec, offlineEssence };
}
