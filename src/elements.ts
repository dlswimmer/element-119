// Symbols and names for elements 1..118 (index 0 is element 1).
const RAW = `H Hydrogen,He Helium,Li Lithium,Be Beryllium,B Boron,C Carbon,N Nitrogen,O Oxygen,F Fluorine,Ne Neon,
Na Sodium,Mg Magnesium,Al Aluminium,Si Silicon,P Phosphorus,S Sulfur,Cl Chlorine,Ar Argon,K Potassium,Ca Calcium,
Sc Scandium,Ti Titanium,V Vanadium,Cr Chromium,Mn Manganese,Fe Iron,Co Cobalt,Ni Nickel,Cu Copper,Zn Zinc,
Ga Gallium,Ge Germanium,As Arsenic,Se Selenium,Br Bromine,Kr Krypton,Rb Rubidium,Sr Strontium,Y Yttrium,Zr Zirconium,
Nb Niobium,Mo Molybdenum,Tc Technetium,Ru Ruthenium,Rh Rhodium,Pd Palladium,Ag Silver,Cd Cadmium,In Indium,Sn Tin,
Sb Antimony,Te Tellurium,I Iodine,Xe Xenon,Cs Caesium,Ba Barium,La Lanthanum,Ce Cerium,Pr Praseodymium,Nd Neodymium,
Pm Promethium,Sm Samarium,Eu Europium,Gd Gadolinium,Tb Terbium,Dy Dysprosium,Ho Holmium,Er Erbium,Tm Thulium,Yb Ytterbium,
Lu Lutetium,Hf Hafnium,Ta Tantalum,W Tungsten,Re Rhenium,Os Osmium,Ir Iridium,Pt Platinum,Au Gold,Hg Mercury,
Tl Thallium,Pb Lead,Bi Bismuth,Po Polonium,At Astatine,Rn Radon,Fr Francium,Ra Radium,Ac Actinium,Th Thorium,
Pa Protactinium,U Uranium,Np Neptunium,Pu Plutonium,Am Americium,Cm Curium,Bk Berkelium,Cf Californium,Es Einsteinium,Fm Fermium,
Md Mendelevium,No Nobelium,Lr Lawrencium,Rf Rutherfordium,Db Dubnium,Sg Seaborgium,Bh Bohrium,Hs Hassium,Mt Meitnerium,Ds Darmstadtium,
Rg Roentgenium,Cn Copernicium,Nh Nihonium,Fl Flerovium,Mc Moscovium,Lv Livermorium,Ts Tennessine,Og Oganesson`;

export interface ElementInfo {
  z: number;
  symbol: string;
  name: string;
  row: number; // 1-based grid row in the table layout (lanthanides 9, actinides 10)
  col: number; // 1-based grid column (1..18)
  family: Family;
}

export type Family =
  | 'nonmetal' | 'noble' | 'alkali' | 'alkaline' | 'metalloid' | 'halogen'
  | 'transition' | 'post' | 'lanthanide' | 'actinide';

function layout(z: number): { row: number; col: number } {
  if (z === 1) return { row: 1, col: 1 };
  if (z === 2) return { row: 1, col: 18 };
  const short = (start: number, row: number) => {
    const i = z - start;
    return { row, col: i < 2 ? i + 1 : i + 11 };
  };
  if (z <= 10) return short(3, 2);
  if (z <= 18) return short(11, 3);
  if (z <= 36) return { row: 4, col: z - 18 };
  if (z <= 54) return { row: 5, col: z - 36 };
  const heavy = (start: number, row: number, fRow: number) => {
    const i = z - start; // 0-based within period of 32
    if (i < 2) return { row, col: i + 1 };
    if (i < 17) return { row: fRow, col: i + 2 }; // f-block: La..Lu / Ac..Lr, cols 4..18
    return { row, col: i - 14 };
  };
  if (z <= 86) return heavy(55, 6, 9);
  return heavy(87, 7, 10);
}

const METALLOIDS = new Set([5, 14, 32, 33, 51, 52]);
const NONMETALS = new Set([1, 6, 7, 8, 15, 16, 34]);
const HALOGENS = new Set([9, 17, 35, 53, 85, 117]);
const NOBLE = new Set([2, 10, 18, 36, 54, 86, 118]);

function family(z: number, row: number, col: number): Family {
  if (NOBLE.has(z)) return 'noble';
  if (HALOGENS.has(z)) return 'halogen';
  if (NONMETALS.has(z)) return 'nonmetal';
  if (METALLOIDS.has(z)) return 'metalloid';
  if (row === 9) return 'lanthanide';
  if (row === 10) return 'actinide';
  if (col === 1) return 'alkali';
  if (col === 2) return 'alkaline';
  if (col >= 3 && col <= 12) return 'transition';
  return 'post';
}

export const ELEMENTS: ElementInfo[] = RAW.replace(/\n/g, '')
  .split(',')
  .map((s, i) => {
    const [symbol, name] = s.trim().split(' ');
    const z = i + 1;
    const { row, col } = layout(z);
    return { z, symbol, name, row, col, family: family(z, row, col) };
  });

export const MAX_Z = 118;
export const IRON = 26;

export function el(z: number): ElementInfo {
  return ELEMENTS[z - 1];
}

/**
 * Inline CSS that shades an element's family color: lighter periods are lighter,
 * heavier periods darker, with a small step across the row so neighbors differ.
 */
export function shadeStyle(e: ElementInfo): string {
  const period = e.row <= 7 ? e.row : e.row - 3; // f-block rows belong to periods 6 and 7
  const t = (period - 1) / 6 + (e.col - 9.5) / 18 * 0.25; // ~-0.12 .. 1.12
  const lighten = Math.max(0, (0.45 - t) * 60);
  const darken = Math.max(0, (t - 0.45) * 60);
  return `--lighten:${lighten.toFixed(0)}%;--darken:${darken.toFixed(0)}%`;
}

/** A few flavor lines for the Grimoire, keyed by atomic number. */
export const LORE: Record<number, string> = {
  1: 'The first thing. Almost nothing, and almost everything.',
  2: 'Born the moment two hydrogens agreed to be one.',
  6: 'The backbone of every living thing. Remember that later.',
  8: 'It burns, it rusts, it breathes.',
  26: 'Iron. Here the stars stop giving and start taking. Every fusion beyond this point costs light.',
  29: 'Copper. The alchemists called it Venus.',
  47: 'Silver. The alchemists called it Luna.',
  50: 'Tin. The alchemists called it Jupiter.',
  79: 'Gold. The Great Work, achieved by brute force. The old masters would weep.',
  80: 'Mercury. Quicksilver. The alchemists swore it was the key to everything.',
  82: 'Lead. They wanted to turn you into gold. You went the long way around.',
  92: 'Uranium. Heavy enough to break itself apart.',
  118: 'Oganesson. The last square. The table ends here. Doesn\'t it?',
};

/** An element's name with its atomic number, for any text that names it: "Iron (26)". */
export function nameZ(z: number): string {
  return `${el(z).name} (${z})`;
}

/** An element's symbol with its atomic number, for short lists: "Fe (26)". */
export function symZ(z: number): string {
  return `${el(z).symbol} (${z})`;
}
