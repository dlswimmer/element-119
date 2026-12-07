/**
 * Omens: every star after the first Calcination draws one. An omen is just a set of
 * multipliers that the game's formulas read, so it changes how a run plays without new systems.
 */
export type OmenId = 'saturn' | 'mercury' | 'venus' | 'mars' | 'moon' | 'sol' | 'jupiter' | 'comet';

export interface Omen {
  id: OmenId;
  name: string;
  text: string; // what the player reads
  weight: number;
  light?: (z: number) => number; // light multiplier per atom
  fusionCost?: number;
  spawnInterval?: number;
  spawnShift?: number; // condensed atoms are this many steps heavier
  igniteCost?: number;
  offline?: number;
  release?: number;
  discovery?: number;
  firstFusionFree?: boolean;
  apprenticeRests?: boolean;
}

const CARBON_COLUMN = new Set([6, 14, 32, 50, 82, 114]);

export const OMENS: Omen[] = [
  {
    id: 'saturn',
    name: 'Saturn ascendant',
    text: 'Carbon (6), silicon (14) and their kin shine 3×, but every fusion costs 25% more light.',
    weight: 1,
    light: (z) => (CARBON_COLUMN.has(z) ? 3 : 1),
    fusionCost: 1.25,
  },
  {
    id: 'mercury',
    name: 'Mercury retrograde',
    text: 'The condenser runs 30% slower, but half the atoms it makes come out one step heavier.',
    weight: 1,
    spawnInterval: 1.3,
    spawnShift: 1,
  },
  {
    id: 'venus',
    name: 'Venus in the furnace',
    text: 'All light ×1.5, but the apprentice rests this star.',
    weight: 1,
    light: () => 1.5,
    apprenticeRests: true,
  },
  {
    id: 'mars',
    name: 'Mars rising',
    text: 'Ignitions cost half as much light, but fusion costs 20% more.',
    weight: 1,
    igniteCost: 0.5,
    fusionCost: 1.2,
  },
  {
    id: 'moon',
    name: 'The Moon full',
    text: 'Light gathered while you are away is tripled this star.',
    weight: 1,
    offline: 3,
  },
  {
    id: 'sol',
    name: 'Sol in conjunction',
    text: 'The first fusion into each element this star costs no light.',
    weight: 1,
    firstFusionFree: true,
  },
  {
    id: 'jupiter',
    name: 'Jupiter’s bounty',
    text: 'Releasing an atom gives 3× the light.',
    weight: 1,
    release: 3,
  },
  {
    id: 'comet',
    name: 'A comet overhead',
    text: 'Forging an element for the first time this star pays 5× the light.',
    weight: 1,
    discovery: 5,
  },
];

export function omen(id: OmenId | null | undefined): Omen | undefined {
  return id ? OMENS.find((o) => o.id === id) : undefined;
}

/** Draw a new omen, never the same one twice in a row. */
export function drawOmen(prev: OmenId | null | undefined, rand = Math.random): OmenId {
  const pool = OMENS.filter((o) => o.id !== prev);
  let r = rand() * pool.reduce((a, o) => a + o.weight, 0);
  for (const o of pool) {
    r -= o.weight;
    if (r < 0) return o.id;
  }
  return pool[pool.length - 1].id;
}
