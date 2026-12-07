import { el } from './elements';

/**
 * Layer 1: the Alembic. Atoms distilled from the crucible are bonded into compounds.
 *
 * Each element has a number of hands (a simplified valence). A group of atoms seals into a
 * compound once every hand can be paired with another atom's hand: that is possible exactly
 * when the total is even and no single atom has more hands than all the others together.
 * Double and triple bonds are allowed, so CO2, N2 and O2 all seal.
 */

export type AlembicUpgradeId = 'vessel' | 'flask' | 'tincture' | 'distiller' | 'bellows' | 'craft' | 'pelican';

export interface AlembicState {
  size: number;
  board: number[][]; // each cell is a multiset of atomic numbers, sorted; [] = empty
  shelf: Record<number, number>; // distilled atoms waiting to be used
  essence: number;
  totalEssence: number;
  compounds: string[]; // keys of every compound ever sealed (kept forever)
  upgrades: Record<AlembicUpgradeId, number>;
  distillZ: number; // element the distiller pulls from the crucible
  distillerPaused: boolean;
  distillClock: number;
  bellowsPaused: boolean;
  guideDone: boolean; // first-compound walkthrough dismissed
  visited: boolean; // Alembic tab opened at least once
  clues: string[]; // recipes whose every ingredient you've had in one fragment (their notes name the ingredients)
}

export function newAlembic(): AlembicState {
  return {
    size: 4,
    board: Array.from({ length: 16 }, () => []),
    shelf: {},
    essence: 0,
    totalEssence: 0,
    compounds: [],
    upgrades: { vessel: 0, flask: 0, tincture: 0, distiller: 0, bellows: 0, craft: 0, pelican: 0 },
    distillZ: 1,
    distillerPaused: false,
    distillClock: 0,
    bellowsPaused: false,
    guideDone: false,
    visited: false,
    clues: [],
  };
}

/** Hands (simplified valence) by the element's column on the table. */
export function hands(z: number): number {
  if (z === 1) return 1;
  const e = el(z);
  if (e.family === 'noble') return 0;
  if (z === 26 || z === 24) return 3; // iron and chromium: their rust-forming state
  const byCol: Record<number, number> = { 1: 1, 2: 2, 13: 3, 14: 4, 15: 3, 16: 2, 17: 1 };
  return byCol[e.col] ?? 2; // transition metals, lanthanides, actinides
}

/** Hands still open on a fragment. 0 with two or more atoms means sealed. */
export function openHands(atoms: number[]): number {
  let sum = 0;
  let max = 0;
  for (const z of atoms) {
    const h = hands(z);
    sum += h;
    if (h > max) max = h;
  }
  const rest = sum - max;
  return max > rest ? max - rest : sum % 2;
}

export function isSealed(atoms: number[]): boolean {
  return atoms.length >= 2 && openHands(atoms) === 0;
}

export function keyOf(atoms: number[]): string {
  return [...atoms].sort((a, b) => a - b).join(',');
}

export interface Named {
  name: string;
  lore?: string;
}

/** Old alchemical and early-chemistry names, keyed by sorted atomic numbers. */
export const NAMED: Record<string, Named> = {
  '1,1': { name: 'Inflammable air', lore: 'It burns with a pale flame and leaves behind only dew.' },
  '1,3': { name: 'Lithic salt' },
  '1,1,4': { name: 'Beryl salt' },
  '1,1,1,1,6': { name: 'Marsh gas', lore: 'It bubbles up from rotting reeds and lights the will-o’-the-wisp.' },
  '1,1,1,7': { name: 'Volatile alkali', lore: 'Once distilled from the horns of harts. It stings the eyes awake.' },
  '1,6,7': { name: 'Prussic spirit', lore: 'It smells of bitter almonds. Handle it with care.' },
  '7,7': { name: 'Azote', lore: '"Without life." A candle dies in it, and so does a mouse.' },
  '8,8': { name: 'Dephlogisticated air', lore: 'A smouldering splint bursts into flame in it.' },
  '1,1,8': { name: 'Aqua', lore: 'The universal solvent, or so they hoped.' },
  '1,1,8,8': { name: 'Oxygenated water' },
  '6,8,8': { name: 'Fixed air', lore: 'The air that is fixed in chalk and freed by acid.' },
  '1,9': { name: 'Fluoric acid', lore: 'It etches glass. No vessel holds it for long.' },
  '1,1,16': { name: 'Hepatic air', lore: 'It stinks of rotten eggs and blackens silver.' },
  '8,8,16': { name: 'Volatile vitriol' },
  '1,1,1,15': { name: 'Wisp-light', lore: 'It catches fire on its own in the night air.' },
  '11,17': { name: 'Sal commune', lore: 'Common salt. Wars have been fought over less.' },
  '1,17': { name: 'Spirit of salt', lore: 'Distilled from salt and oil of vitriol. It eats iron.' },
  '17,17': { name: 'Marine acid air', lore: 'A green, choking vapour.' },
  '1,8,11': { name: 'Caustic lye' },
  '1,8,19': { name: 'Potash lye' },
  '17,19': { name: 'Sylvine salt' },
  '8,12': { name: 'Magnesia' },
  '8,20': { name: 'Quicklime', lore: 'Pour water on it and it boils.' },
  '9,9,20': { name: 'Fluorspar' },
  '6,8,8,8,20': { name: 'Chalk' },
  '8,8,14': { name: 'Silica', lore: 'Rock crystal, sand and flint are all one substance.' },
  '8,8,8,13,13': { name: 'Alumina' },
  '8,8,8,26,26': { name: 'Crocus of Mars', lore: 'Iron’s red rust, the saffron of the planet of war.' },
  '1,7,8,8,8': { name: 'Aqua fortis', lore: '"Strong water." It parts silver from gold.' },
  '1,1,8,8,8,8,16': { name: 'Oil of vitriol', lore: 'The great acid of the Art.' },
  // past iron: worth pushing a star further for
  '8,27': { name: 'Zaffre', lore: 'Roasted cobalt. It stains glass the blue of deep water.' },
  '8,29': { name: 'Aes ustum', lore: 'Burnt copper. Thrown on a fire, it turns the flame green.' },
  '8,30': { name: 'Philosopher\u2019s wool', lore: 'Zinc burns to soft white flakes that drift like wool.' },
  '17,17,17,26': { name: 'Oil of Mars', lore: 'Iron dissolved in spirit of salt. It drinks the air and weeps.' },
};

/**
 * Perks: a named compound sealed in the alembic grants its perk while at least one sits on the
 * board. Copies don't stack, so a varied board beats a board of the single best compound.
 */
export type PerkKind =
  | 'condenser' | 'offline' | 'fusionCost' | 'apprentice' | 'release' | 'distiller'
  | 'ignite' | 'heavyLight' | 'prima' | 'discovery' | 'light' | 'essence';

export interface Perk {
  kind: PerkKind;
  mul: number;
  text: string;
}

export const PERKS: Record<string, Perk> = {
  '1,1': { kind: 'condenser', mul: 0.9, text: 'Condenser 10% faster' },
  '8,8': { kind: 'light', mul: 1.1, text: '+10% light from every atom' },
  '1,1,8': { kind: 'offline', mul: 1.5, text: '+50% light while you are away' },
  '6,8,8': { kind: 'fusionCost', mul: 0.9, text: 'Fusion costs 10% less light' },
  '1,1,1,1,6': { kind: 'apprentice', mul: 0.85, text: 'Apprentice 15% faster' },
  '1,1,1,7': { kind: 'discovery', mul: 2, text: 'First forging of each element pays 2\u00d7 light' },
  '11,17': { kind: 'release', mul: 2, text: 'Releasing an atom gives 2\u00d7 light' },
  '1,17': { kind: 'distiller', mul: 0.75, text: 'Distiller 25% faster' },
  '8,20': { kind: 'ignite', mul: 0.85, text: 'Ignitions cost 15% less light' },
  '8,8,8,26,26': { kind: 'heavyLight', mul: 1.5, text: 'Iron (26) and heavier shine 50% brighter' },
  '1,1,8,8,8,8,16': { kind: 'prima', mul: 1.1, text: '+10% prima materia from Calcination' },
  '8,27': { kind: 'essence', mul: 1.15, text: '+15% essence' },
};

/** Multiplier for a perk kind from the compounds sealed on the board right now. */
export function perkMul(a: AlembicState | undefined, kind: PerkKind): number {
  if (!a) return 1;
  let m = 1;
  const seen = new Set<string>();
  for (const c of a.board) {
    if (!isSealed(c)) continue;
    const k = keyOf(c);
    const p = PERKS[k];
    if (p && p.kind === kind && !seen.has(k)) {
      seen.add(k);
      m *= p.mul;
    }
  }
  return m;
}

/** Perks active right now, for display. */
export function activePerks(a: AlembicState): { key: string; perk: Perk }[] {
  const keys = new Set(a.board.filter(isSealed).map(keyOf));
  return [...keys].filter((k) => PERKS[k]).map((k) => ({ key: k, perk: PERKS[k] }));
}

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const sub = (n: number) => (n === 1 ? '' : String(n).split('').map((d) => SUB[Number(d)]).join(''));

// Order symbols the way formulas are usually written: metals first, then nonmetals by rising pull.
const NONMETAL_ORDER = ['B', 'Si', 'C', 'Sb', 'As', 'P', 'N', 'H', 'Te', 'Se', 'S', 'At', 'I', 'Br', 'Cl', 'O', 'F'];
function rank(z: number): number {
  const i = NONMETAL_ORDER.indexOf(el(z).symbol);
  return i < 0 ? -100 + z / 1000 : i;
}

export function formula(atoms: number[]): string {
  const counts = new Map<number, number>();
  for (const z of atoms) counts.set(z, (counts.get(z) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([z, n]) => el(z).symbol + sub(n))
    .join('');
}

export function compoundName(atoms: number[]): string {
  return NAMED[keyOf(atoms)]?.name ?? formula(atoms);
}

/** Essence per second given off by one sealed compound, before multipliers. */
export function baseEssence(atoms: number[]): number {
  const mass = atoms.reduce((a, z) => a + z, 0);
  return 0.002 * mass * atoms.length;
}

/** Each kind of compound ever sealed adds 5% to essence. */
export function essenceMultiplier(a: AlembicState): number {
  return (1 + 0.05 * a.compounds.length) * (1 + 0.25 * a.upgrades.tincture);
}

/** Essence per second from every sealed compound. `extra` folds in bonuses from outside the Alembic. */
export function essenceRate(a: AlembicState, extra = 1): number {
  let r = 0;
  for (const c of a.board) if (isSealed(c)) r += baseEssence(c);
  return r * essenceMultiplier(a) * perkMul(a, 'essence') * extra;
}

/** One-time essence for sealing a compound the first time. */
export function discoveryEssence(atoms: number[]): number {
  return Math.ceil(baseEssence(atoms) * 150);
}

/** Every compound ever sealed adds 5% to all light in the crucible. */
export function compoundLightBonus(a: AlembicState | undefined): number {
  return 1 + 0.05 * (a?.compounds.length ?? 0);
}

export function vesselMax(a: AlembicState): number {
  return 4 + a.upgrades.vessel;
}

export type BondResult =
  | { ok: true; atoms: number[]; sealed: boolean; firstEver: boolean; clues?: string[] }
  | { ok: false; reason: 'sealed' | 'inert' | 'full'; atoms: number[] };

export function canBond(a: AlembicState, from: number, to: number): BondResult | null {
  const x = a.board[from];
  const y = a.board[to];
  if (!x?.length || !y?.length || from === to) return null;
  const atoms = [...x, ...y].sort((p, q) => p - q);
  if (isSealed(x) || isSealed(y)) return { ok: false, reason: 'sealed', atoms };
  if (!openHands(x) || !openHands(y)) return { ok: false, reason: 'inert', atoms };
  if (atoms.length > vesselMax(a)) return { ok: false, reason: 'full', atoms };
  const sealed = isSealed(atoms);
  return { ok: true, atoms, sealed, firstEver: sealed && !a.compounds.includes(keyOf(atoms)) };
}

/** Distinct elements in a group of atoms, as a key: "1,8" for anything made of H and O. */
export function elementSet(atoms: number[]): string {
  return [...new Set(atoms)].sort((x, y) => x - y).join(',');
}

/** A fragment made of exactly a recipe's elements earns that recipe's clue. Returns new clues. */
export function learnClues(a: AlembicState, atoms: number[]): string[] {
  const set = elementSet(atoms);
  const fresh = Object.keys(NAMED).filter((k) => !a.clues.includes(k) && elementSet(k.split(',').map(Number)) === set);
  a.clues.push(...fresh);
  return fresh;
}

export function addEssence(a: AlembicState, n: number) {
  a.essence += n;
  if (n > 0) a.totalEssence += n;
}

export function bond(a: AlembicState, from: number, to: number): BondResult | null {
  const res = canBond(a, from, to);
  if (!res?.ok) return res;
  a.board[from] = [];
  a.board[to] = res.atoms;
  res.clues = learnClues(a, res.atoms);
  if (res.firstEver) {
    a.compounds.push(keyOf(res.atoms));
    addEssence(a, discoveryEssence(res.atoms));
  }
  return res;
}

/** Put one atom from the shelf on an empty cell (the given one, or the first free). Returns the cell or -1. */
export function place(a: AlembicState, z: number, cell = -1): number {
  if (!a.shelf[z]) return -1;
  const i = cell >= 0 ? (a.board[cell]?.length ? -1 : cell) : a.board.findIndex((c) => !c.length);
  if (i < 0) return -1;
  a.shelf[z]--;
  if (!a.shelf[z]) delete a.shelf[z];
  a.board[i] = [z];
  return i;
}

/** Break a tile back into atoms on the shelf. Nothing is lost. */
export function dissolve(a: AlembicState, i: number): number[] {
  const atoms = a.board[i];
  if (!atoms?.length) return [];
  a.board[i] = [];
  for (const z of atoms) a.shelf[z] = (a.shelf[z] ?? 0) + 1;
  return atoms;
}

export function shelve(a: AlembicState, z: number, n = 1) {
  a.shelf[z] = (a.shelf[z] ?? 0) + n;
}

export interface AlembicUpgradeDef {
  id: AlembicUpgradeId;
  name: string;
  max: number;
  cost: (lvl: number) => number;
  blurb: string;
  /** Short effect at a level, shown as "now → next". Empty when the level does nothing yet. */
  effect: (lvl: number) => string;
}

export function distillInterval(lvl: number): number {
  return Math.max(2, 20 * 0.8 ** (lvl - 1));
}

/** Levels of the condenser and apprentice kept through Calcination. */
export function keptLevels(lvl: number): number {
  return 2 * lvl;
}

export const ALEMBIC_UPGRADES: AlembicUpgradeDef[] = [
  {
    id: 'vessel',
    name: 'Wider vessel',
    max: 4,
    cost: (l) => Math.ceil(60 * 10 ** l),
    blurb: 'Compounds can hold more atoms',
    effect: (l) => `${4 + l} atoms`,
  },
  {
    id: 'flask',
    name: 'Larger alembic',
    max: 2,
    cost: (l) => Math.ceil(1500 * 20 ** l),
    blurb: 'More room in the alembic',
    effect: (l) => `${4 + l}×${4 + l}`,
  },
  {
    id: 'tincture',
    name: 'Tincture',
    max: 30,
    cost: (l) => Math.ceil(30 * 2.5 ** l),
    blurb: 'More essence from every compound',
    effect: (l) => `+${l * 25}% essence`,
  },
  {
    id: 'distiller',
    name: 'Distiller',
    max: 12,
    cost: (l) => Math.ceil(120 * 3 ** l),
    blurb: 'Pulls atoms of an element you choose out of the crucible on its own',
    effect: (l) => (l ? `every ${distillInterval(l).toFixed(1)}s` : ''),
  },
  {
    id: 'bellows',
    name: 'Bellows',
    max: 1,
    cost: () => 2500,
    blurb: 'Ignites the next stellar stage by itself once you can afford it',
    effect: (l) => (l ? 'stages ignite on their own' : ''),
  },
  {
    id: 'craft',
    name: 'Kept craft',
    max: 6,
    cost: (l) => Math.ceil(2000 * 6 ** l),
    blurb: 'Your condenser and apprentice keep some levels through Calcination',
    effect: (l) => (l ? `keep up to Lv ${keptLevels(l)}` : ''),
  },
  {
    id: 'pelican',
    name: 'The Pelican',
    max: 1,
    cost: () => 5e7,
    blurb: 'A sealed glass vessel that feeds on its own contents. Fill it, and the Art of Dissolution may begin',
    effect: (l) => (l ? 'full' : ''),
  },
];

/** The Pelican only appears once Kept craft is complete: a long goal for surplus essence. */
export function upgradeVisible(a: AlembicState, id: AlembicUpgradeId): boolean {
  if (id !== 'pelican') return true;
  const craft = ALEMBIC_UPGRADES.find((u) => u.id === 'craft')!;
  return a.upgrades.craft >= craft.max;
}

export function buyAlembic(a: AlembicState, id: AlembicUpgradeId): boolean {
  const def = ALEMBIC_UPGRADES.find((u) => u.id === id)!;
  const lvl = a.upgrades[id];
  if (lvl >= def.max || !upgradeVisible(a, id)) return false;
  const cost = def.cost(lvl);
  if (a.essence < cost) return false;
  a.essence -= cost;
  a.upgrades[id] = lvl + 1;
  if (id === 'flask') resizeAlembic(a, 4 + a.upgrades.flask);
  return true;
}

function resizeAlembic(a: AlembicState, size: number) {
  const board: number[][] = Array.from({ length: size * size }, () => []);
  for (let r = 0; r < a.size; r++) for (let c = 0; c < a.size; c++) board[r * size + c] = a.board[r * a.size + c];
  a.board = board;
  a.size = size;
}

/**
 * An order to add the given atoms one at a time so the fragment never seals early.
 * Returns null if no such order exists (or the multiset itself doesn't seal).
 */
export function buildOrder(atoms: number[]): number[] | null {
  if (!isSealed(atoms)) return null;
  const sorted = [...atoms].sort((a, b) => a - b);
  const out: number[] = [];
  const used = sorted.map(() => false);
  const go = (): boolean => {
    if (out.length === sorted.length) return true;
    for (let i = 0; i < sorted.length; i++) {
      if (used[i] || (i > 0 && sorted[i] === sorted[i - 1] && !used[i - 1])) continue;
      const z = sorted[i];
      if (out.length && (!openHands(out) || !hands(z))) continue;
      out.push(z);
      const last = out.length === sorted.length;
      if (last || out.length < 2 || !isSealed(out)) {
        used[i] = true;
        if (go()) return true;
        used[i] = false;
      }
      out.pop();
    }
    return false;
  };
  return go() ? out : null;
}
