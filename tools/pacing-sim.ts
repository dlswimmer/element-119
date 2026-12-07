import {
  newState, tick, canFuse, fuse, UPGRADES, buy, ignite, STAGES, totalRate, release, ceiling,
  missingForNextStage, fuelCount, fuelZ, addLight, canSupernova, supernova, OFFLINE_RATE, OFFLINE_CAP_SEC, flareMultiplier, type State,
} from '../src/game';
import { BOOSTS, claim, readyIn } from '../src/boosts';
import {
  NAMED, ALEMBIC_UPGRADES, buyAlembic, baseEssence, bond, buildOrder, dissolve, isSealed, place, vesselMax, compoundName,
} from '../src/chemistry';
import { alembicUnlocked, distill, alembicRate } from '../src/game';

// Pacing simulator for layers 0 and 1.
// Usage: npm run sim -- <name> <session minutes> <sessions per day> <seconds per move> <days> <stars>
// e.g.   npm run sim -- casual 15 4 3 14 3
// The bot plays greedily toward the next missing element, buys the cheapest upgrade,
// ignites stages when it can and goes supernova as soon as it's allowed.
const [, , name = 'casual', sessMinStr = '15', perDayStr = '4', actGapStr = '2', daysStr = '14'] = process.argv;
const sessSec = Number(sessMinStr) * 60;
const perDay = Number(perDayStr);
const actGap = Number(actGapStr);
const days = Number(daysStr);

// fake clock for boosts
let now = Date.UTC(2026, 0, 1);
Date.now = () => now;

const s: State = newState();
let played = 0;
const log: string[] = [];
let lastStage = 0;
const fmtT = (sec: number) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `day ${d + 1} ${h}h${String(m).padStart(2, '0')}` : `${h}h${String(m).padStart(2, '0')}`;
};

function playerAction() {
  const missing = missingForNextStage(s);
  const target = missing[0] ?? ceiling(s);
  const readyToIgnite = STAGES[s.stage + 1] && !missing.length;
  let best: [number, number, number] | null = null;
  for (let i = 0; i < s.board.length; i++) for (let j = 0; j < s.board.length; j++) {
    if (i === j || !s.board[i] || !s.board[j]) continue;
    const r = canFuse(s.board[i], s.board[j], s);
    if (!r || !r.ok) continue;
    if (readyToIgnite && (s.board[i] === fuelZ(s) || s.board[j] === fuelZ(s)) && fuelCount(s) <= 2) continue;
    let score = r.discovered ? 10000 : 0;
    score += r.z <= target ? r.z * 10 : -r.z;
    score += Math.min(s.board[i], s.board[j]);
    if (!best || score > best[2]) best = [i, j, score];
  }
  if (best && best[2] > 0) return fuse(s, best[0], best[1]);
  if (s.board.every((z) => z)) {
    let worst = -1;
    for (let i = 0; i < s.board.length; i++) {
      const has = s.board.some((z, j) => j !== i && canFuse(s.board[i], z, s)?.ok);
      if (!has && (worst < 0 || s.board[i] > s.board[worst])) worst = i;
    }
    if (worst >= 0) release(s, worst);
  }
}

// ---------- layer 1 bot: build the best named compound it can, one atom at a time ----------
const RECIPES = Object.keys(NAMED).map((k) => k.split(',').map(Number)).map((atoms) => ({ atoms, order: buildOrder(atoms)!, value: baseEssence(atoms) }))
  .filter((r) => r.order).sort((a, b) => b.value - a.value);
let work: { cell: number; order: number[]; step: number; waited: number; key: string } | null = null;
const skip = new Set<string>(); // recipes given up on this run (an atom never showed up)
function alembicAction() {
  if (!alembicUnlocked(s)) return;
  const a = s.alembic;
  if (work && work.step > 0 && a.board[work.cell]?.length !== work.step) work = null; // something changed under us
  if (!work) {
    const cap = ceiling(s);
    const ok = (r: (typeof RECIPES)[number]) => r.atoms.length <= vesselMax(a) && Math.max(...r.atoms) <= cap && !skip.has(r.atoms.join(','));
    const fresh = RECIPES.find((r) => ok(r) && !a.compounds.includes(r.atoms.join(',')));
    const r = fresh ?? RECIPES.find(ok);
    if (!r) return;
    const empty = a.board.map((c, i) => (c.length ? -1 : i)).filter((i) => i >= 0);
    if (empty.length < 2) {
      // make room: dissolve the weakest compound if the target is clearly better
      let worst = -1;
      a.board.forEach((c, i) => { if (c.length && (worst < 0 || baseEssence(c) < baseEssence(a.board[worst]))) worst = i; });
      if (worst < 0 || (!fresh && baseEssence(a.board[worst]) * 1.5 > r.value)) return;
      dissolve(a, worst);
      return;
    }
    work = { cell: -1, order: r.order, step: 0, waited: 0, key: r.atoms.join(',') };
  }
  const z = work.order[work.step];
  if (!a.shelf[z]) {
    // distill it from the crucible, keeping fuel and the last copy of a needed element
    const i = s.board.findIndex((x) => x === z);
    if (i >= 0 && !(z === fuelZ(s) && fuelCount(s) <= 2)) distill(s, i);
    else if (++work.waited > 40) {
      skip.add(work.key);
      if (work.cell >= 0) dissolve(a, work.cell);
      work = null;
    }
    return;
  }
  const cell = place(a, z);
  if (cell < 0) return;
  if (work.step === 0) work.cell = cell;
  else bond(a, cell, work.cell);
  work.step++;
  if (work.step === work.order.length) {
    if (!isSealed(a.board[work.cell])) throw new Error('recipe did not seal');
    work = null;
  }
}
function alembicShop() {
  if (!alembicUnlocked(s)) return;
  const a = s.alembic;
  const ups = ALEMBIC_UPGRADES.map((u) => ({ u, c: u.cost(a.upgrades[u.id]) })).filter((x) => a.upgrades[x.u.id] < x.u.max).sort((p, q) => p.c - q.c);
  if (ups[0]) buyAlembic(a, ups[0].u.id);
  a.distillZ = 1;
}

function shop() {
  alembicShop();
  if (ignite(s)) return;
  const next = STAGES[s.stage + 1];
  const ups = UPGRADES.map((u) => ({ u, c: u.cost(s.upgrades[u.id]) }))
    .filter((x) => s.upgrades[x.u.id] < x.u.max).sort((a, b) => a.c - b.c);
  if (ups[0] && (!next || missingForNextStage(s).length || ups[0].c < next.cost * 0.25 || s.light > next.cost + ups[0].c)) buy(s, ups[0].u.id);
}

async function rituals() {
  if (s.stage < 1) return;
  for (const b of BOOSTS) if (!readyIn(s.boosts, b.id)) await claim(s, b.id);
}

const STARS = Number(process.argv[7] ?? 3);
let stars = 0;
let lastNovaPlayed = 0;
const record = () => {
  // PUSH=<z>: hold off Calcinating until every element up to z is forged (or 45 min into the star)
  const push = Number(process.env.PUSH ?? 0);
  const pushing = push > 26 && played - lastNovaPlayed < 45 * 60 && s.runFound.filter((z) => z <= push).length < push;
  if (canSupernova(s) && !pushing) {
    const gain = supernova(s);
    skip.clear();
    stars++;
    log.push(`${fmtT(played)} played, ${fmtT(now / 1000 - Date.UTC(2026, 0, 1) / 1000)} calendar → SUPERNOVA #${stars} (+${gain} stardust, this star took ${fmtT(played - lastNovaPlayed)} of play) · essence ${Math.floor(s.alembic.essence)} (+${alembicRate(s).toFixed(1)}/s) · compounds ${s.alembic.compounds.length} · alembic ${JSON.stringify(s.alembic.upgrades)}`);
    lastNovaPlayed = played;
    lastStage = 0;
  }
  if (s.stage !== lastStage) {
    log.push(`${fmtT(played)} played, ${fmtT(now / 1000 - Date.UTC(2026, 0, 1) / 1000)} calendar → ${STAGES[s.stage].name} (found ${s.discovered.length})`);
    lastStage = s.stage;
  }
};

const gapSec = 86400 / perDay - sessSec;
for (let d = 0; d < days * perDay && stars < STARS; d++) {
  await rituals();
  for (let t = 0; t < sessSec; t++) {
    tick(s, 1); now += 1000; played++;
    if (t % actGap === 0) { playerAction(); if (t % (actGap * 2) === 0) alembicAction(); }
    if (t % 10 === 0) { shop(); await rituals(); }
    record();
  }
  // away: half rate, capped, flare not counted
  const away = Math.min(gapSec, OFFLINE_CAP_SEC);
  addLight(s, (totalRate(s) / flareMultiplier(s)) * away * OFFLINE_RATE);
  s.alembic.essence += alembicRate(s) * away * OFFLINE_RATE;
  now += gapSec * 1000;
  shop();
  record();
}
console.log(`== ${name}: ${sessMinStr} min sessions, ${perDay}/day, an action every ${actGap}s ==`);
console.log(log.join('\n'));
console.log(`alembic: essence ${Math.floor(s.alembic.essence)} rate ${alembicRate(s).toFixed(2)}/s compounds ${s.alembic.compounds.map((k) => compoundName(k.split(',').map(Number))).join(', ')} upgrades ${JSON.stringify(s.alembic.upgrades)}`);
console.log(`light ${s.light.toExponential(2)} rate ${totalRate(s).toExponential(2)} missing ${missingForNextStage(s).join(",")}`);
console.log(`end: ${fmtT(played)} played over ${days} days, found ${s.discovered.length}, stage ${STAGES[s.stage].name}, upgrades ${JSON.stringify(s.upgrades)}`);
