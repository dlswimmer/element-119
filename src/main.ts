import './style.css';
import { ELEMENTS, IRON as IRON_Z, LORE, MAX_Z, el, nameZ, shadeStyle, symZ } from './elements';
import { BOOSTS, boostSource, claim, initDevMode, isActive, readyIn, type BoostId } from './boosts';
import {
  STAGES,
  UPGRADES,
  buy,
  ceiling,
  ignite,
  missingForNextStage,
  fuelCount,
  fuelZ,
  canSupernova,
  stardustFor,
  stardustBonus,
  supernova,
  SUPERNOVA_STAGE,
  release,
  canFuse,
  discoveryBonus,
  fuse,
  load,
  newState,
  save,
  spawnMax,
  tick,
  totalRate,
  atomRate,
  fusionCost,
  anyPaused,
  setAllPaused,
  apprenticeInterval,
  FOCUS_LEVEL,
  UNEQUAL_LEVEL,
  type ApprenticeFocus,
  SAVE_KEY,
  type State,
  alembicUnlocked,
  currentOmen,
  orderText,
  condenserInterval,
  igniteCost,
  primaFor,
  alembicRate,
  alembicMultiplier,
  distill,
} from './game';
import {
  ALEMBIC_UPGRADES,
  NAMED,
  PERKS,
  activePerks,
  upgradeVisible,
  baseEssence,
  bond,
  buyAlembic,
  canBond,
  compoundName,
  discoveryEssence,
  dissolve,
  distillInterval,
  formula,
  hands,
  isSealed,
  keyOf,
  keptLevels,
  openHands,
  place,
  vesselMax,
} from './chemistry';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

// Player-facing names for the first prestige (internally still "supernova" / "stardust").
const PRESTIGE = {
  name: 'Calcination',
  button: 'Calcinate the crucible',
  currency: 'prima materia',
  count: 'Calcinations',
  blurb:
    'The first operation of the Art: burn everything in the crucible down to ash. The board, light, upgrades and stages reset; the Grimoire stays.',
  done: (gain: number) => `The crucible burns down to white ash. +${gain} prima materia. The Work begins again.`,
};

const devMode = initDevMode();
const loaded = load();
let s: State = loaded.state;

// ---------- formatting ----------
const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
function fmt(n: number): string {
  if (n < 0) return '-' + fmt(-n);
  if (n < 1000) return n < 10 ? n.toFixed(1).replace(/\.0$/, '') : Math.floor(n).toString();
  const tier = Math.min(SUFFIX.length - 1, Math.floor(Math.log10(n) / 3));
  const v = n / 1000 ** tier;
  return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toString()) + SUFFIX[tier];
}
function fmtTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

// ---------- toasts ----------
function toast(msg: string, kind: 'info' | 'good' | 'warn' | 'arcane' = 'info') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = msg;
  const box = $('#toasts');
  box.append(t);
  while (box.children.length > 3) box.firstElementChild!.remove();
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3200);
}

// ---------- tabs ----------
let view = 'lab';
document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) =>
  b.addEventListener('click', () => {
    view = b.dataset.view!;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === b));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
    if (view === 'table') renderTable();
    if (view === 'grimoire') renderGrimoire();
    if (view === 'auto') renderAuto();
    if (view === 'alembic') {
      s.alembic.visited = true;
      b.classList.remove('new');
      renderAlembic();
    }
  }),
);

// ---------- board ----------
const boardEl = $('#board');
let selected = -1;

function tileHTML(z: number) {
  const e = el(z);
  return `<div class="tile fam-${e.family}" style="${shadeStyle(e)}" data-z="${z}"><span class="z">${z}</span><span class="sym">${e.symbol}</span></div>`;
}

function renderBoard(flash: number[] = [], kind = 'pop') {
  boardEl.style.setProperty('--n', String(s.size));
  boardEl.innerHTML = s.board
    .map((z, i) => `<div class="cell${i === selected ? ' selected' : ''}" data-i="${i}">${z ? tileHTML(z) : ''}</div>`)
    .join('');
  for (const i of flash) boardEl.children[i]?.firstElementChild?.classList.add(kind);
  if (selected >= 0) markPartners(selected);
  if (!drag) idleInfo();
}

/** Outline every atom the given one could fuse with right now. */
function markPartners(from: number) {
  const a = s.board[from];
  s.board.forEach((b, i) => {
    if (i === from || !b) return;
    if (canFuse(a, b, s)?.ok) boardEl.children[i]?.classList.add('can');
  });
}

function onFuse(from: number, to: number) {
  const res = fuse(s, from, to);
  if (!res) return;
  if (!res.ok) {
    if (res.reason === '119') {
      toast('Something on the other side of the table pushes back. Not yet.', 'arcane');
      renderTable();
    } else if (res.reason === 'beyond') toast(`Z = ${res.z}. There's nothing out there. Yet.`, 'warn');
    else if (res.reason === 'balance')
      toast('Too lopsided. An atom only fuses with a partner at least half its size.', 'warn');
    else if (res.reason === 'stage')
      toast(`${STAGES[s.stage].name} can't forge ${nameZ(res.z)}. Ignite the next stage.`, 'warn');
    else toast(`Forging ${nameZ(res.z)} needs ${fmt(res.need!)} light.`, 'warn');
    boardEl.children[to]?.firstElementChild?.classList.add('shake');
    return;
  }
  const e = el(res.z);
  if (res.firstEver) {
    toast(`New element: ${e.name} (${e.symbol}, ${e.z}). +${fmt(discoveryBonus(res.z, s))} light`, 'good');
    if (LORE[res.z]) setTimeout(() => toast(LORE[res.z], 'arcane'), 700);
  } else if (res.discovered) {
    toast(`${nameZ(e.z)} forged again this run. +${fmt(discoveryBonus(res.z, s))} light`, 'good');
  }
  renderBoard([to], res.discovered ? 'discover' : 'pop');
  renderTableCount();
}

function onMove(from: number, to: number) {
  s.board[to] = s.board[from];
  s.board[from] = 0;
  renderBoard([to]);
}

// pointer handling: drag to fuse/move, or tap-select then tap-target
let drag: { from: number; ghost: HTMLElement; startX: number; startY: number; moved: boolean; over: number } | null =
  null;

const releaseEl = $('#release');
function overRelease(x: number, y: number): boolean {
  return !!document.elementFromPoint(x, y)?.closest('#release');
}
const distillEl = $('#distill');
function overDistill(x: number, y: number): boolean {
  return alembicUnlocked(s) && !!document.elementFromPoint(x, y)?.closest('#distill');
}
function doDistill(i: number) {
  const z = distill(s, i);
  if (z) toast(`${nameZ(z)} distilled to the Alembic's shelf (${s.alembic.shelf[z]} there).`, 'arcane');
  renderBoard();
}
distillEl.addEventListener('click', () => {
  if (selected < 0) return toast('Drag an atom here, or tap an atom and then tap here, to send it to the Alembic.', 'info');
  const i = selected;
  selected = -1;
  doDistill(i);
});
function doRelease(i: number) {
  const z = s.board[i];
  const v = release(s, i);
  if (v) toast(`Released ${nameZ(z)}. +${fmt(v)} light`, 'info');
  renderBoard();
}
releaseEl.addEventListener('click', () => {
  if (selected < 0) return toast('Drag an atom here, or tap an atom and then tap here, to release it.', 'info');
  const i = selected;
  selected = -1;
  doRelease(i);
});

function cellAt(x: number, y: number): number {
  const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('.cell');
  return hit && boardEl.contains(hit) ? Number(hit.dataset.i) : -1;
}

const infoEl = $('#fuse-info');
function setInfo(text: string, kind: '' | 'ok' | 'bad' = '') {
  infoEl.textContent = text;
  infoEl.className = `fuse-info ${kind}`;
}
function idleInfo() {
  if (selected >= 0 && s.board[selected])
    setInfo(`${nameZ(s.board[selected])} selected. Tap an outlined partner to fuse, or an empty cell to move.`);
  else setInfo(goalLine());
}

/** What to aim for right now, shown above the board when nothing is selected. */
function goalLine(): string {
  const next = STAGES[s.stage + 1];
  const missing = missingForNextStage(s);
  if (canSupernova(s) && (!next || missing.length || s.light < igniteCost(s)))
    return `Ready to ${PRESTIGE.name.toLowerCase().replace(/ion$/, 'e')}, or push further for more ${PRESTIGE.currency}.`;
  if (!next) return 'Drag an atom onto another to fuse.';
  if (missing.length)
    return `Goal: forge ${missing.slice(0, 4).map(symZ).join(', ')}${missing.length > 4 ? ` +${missing.length - 4} more` : ''} to open ${next.name}.`;
  const cost = igniteCost(s);
  if (s.light < cost) return `Goal: ${fmt(cost)} light to ignite ${next.name}${etaFor(cost)}.`;
  if (!fuelCount(s)) return `Goal: get ${nameZ(fuelZ(s))} on the board as fuel, then ignite ${next.name}.`;
  return `Ready: ignite ${next.name}.`;
}

function etaFor(need: number): string {
  const rate = totalRate(s);
  if (rate <= 0) return '';
  const sec = Math.ceil((need - s.light) / rate);
  return sec < 3600 ? ` (about ${sec < 60 ? `${sec}s` : `${Math.ceil(sec / 60)}m`})` : '';
}

/** Describe fusing a into b in the banner above the board. */
function describeFusion(a: number, b: number) {
  const res = canFuse(a, b, s);
  if (!res) return idleInfo();
  const lhs = `${symZ(a)} + ${symZ(b)}`;
  if (res.ok) return setInfo(`${lhs} → ${nameZ(res.z)}${res.firstEver ? ' (new!)' : res.discovered ? ' (new this run)' : ''} · costs ${fmt(res.cost)} light`, 'ok');
  const why =
    res.reason === '119' ? `${lhs} → ??? Something pushes back.`
    : res.reason === 'beyond' ? `${lhs} → Z ${res.z}. Nothing exists out there.`
    : res.reason === 'balance' ? `${lhs}: too lopsided. Partners must be at least half the size.`
    : res.reason === 'stage' ? `${lhs} → ${nameZ(res.z)}: locked until the next stellar stage.`
    : `${lhs} → ${nameZ(res.z)}: needs ${fmt(res.need!)} light${etaFor(res.need!)}.`;
  setInfo(why, 'bad');
}

function setPreview(i: number) {
  boardEl.querySelectorAll('.over').forEach((p) => p.classList.remove('over'));
  if (!drag || i < 0 || i === drag.from || !s.board[i]) {
    if (drag) setInfo(`Moving ${nameZ(s.board[drag.from])}`);
    else idleInfo();
    return;
  }
  (boardEl.children[i] as HTMLElement).classList.add('over');
  describeFusion(s.board[drag.from], s.board[i]);
}

boardEl.addEventListener('pointerdown', (ev) => {
  const cell = (ev.target as HTMLElement).closest<HTMLElement>('.cell');
  if (!cell) return;
  const i = Number(cell.dataset.i);
  if (!s.board[i]) return;
  ev.preventDefault();
  const tile = cell.firstElementChild as HTMLElement;
  const ghost = tile.cloneNode(true) as HTMLElement;
  const r = tile.getBoundingClientRect();
  ghost.classList.add('ghost');
  ghost.style.width = `${r.width}px`;
  ghost.style.height = `${r.height}px`;
  ghost.style.left = `${ev.clientX - r.width / 2}px`;
  ghost.style.top = `${ev.clientY - r.height / 2}px`;
  drag = { from: i, ghost, startX: ev.clientX, startY: ev.clientY, moved: false, over: -1 };
});

window.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY) > 6) {
    drag.moved = true;
    document.body.append(drag.ghost);
    (boardEl.children[drag.from] as HTMLElement).classList.add('lifted');
    markPartners(drag.from);
  }
  if (!drag.moved) return;
  const w = drag.ghost.offsetWidth;
  drag.ghost.style.left = `${ev.clientX - w / 2}px`;
  drag.ghost.style.top = `${ev.clientY - w / 2}px`;
  releaseEl.classList.toggle('hot', overRelease(ev.clientX, ev.clientY));
  distillEl.classList.toggle('hot', overDistill(ev.clientX, ev.clientY));
  const over = cellAt(ev.clientX, ev.clientY);
  if (over !== drag.over) {
    drag.over = over;
    setPreview(over);
  }
});

window.addEventListener('pointerup', (ev) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  d.ghost.remove();
  setPreview(-1);
  (boardEl.children[d.from] as HTMLElement)?.classList.remove('lifted');
  releaseEl.classList.remove('hot');
  distillEl.classList.remove('hot');
  if (d.moved) {
    selected = -1;
    if (overRelease(ev.clientX, ev.clientY)) return doRelease(d.from);
    if (overDistill(ev.clientX, ev.clientY)) return doDistill(d.from);
    const to = cellAt(ev.clientX, ev.clientY);
    if (to < 0 || to === d.from) return renderBoard();
    if (s.board[to]) onFuse(d.from, to);
    else onMove(d.from, to);
    return;
  }
  // tap
  handleTap(d.from);
});

window.addEventListener('pointercancel', () => {
  if (!drag) return;
  drag.ghost.remove();
  drag = null;
  setPreview(-1);
  renderBoard();
});

function handleTap(i: number) {
  if (selected < 0) {
    selected = i;
  } else if (selected === i) {
    selected = -1;
  } else {
    const from = selected;
    selected = -1;
    if (s.board[i]) return onFuse(from, i);
    return onMove(from, i);
  }
  renderBoard();
}

// tapping an empty cell while something is selected moves it there
boardEl.addEventListener('click', (ev) => {
  const cell = (ev.target as HTMLElement).closest<HTMLElement>('.cell');
  if (!cell) return;
  const i = Number(cell.dataset.i);
  if (!s.board[i] && selected >= 0) {
    const from = selected;
    selected = -1;
    onMove(from, i);
  }
});


// ---------- stellar stage ----------
/** "Next: Co (27) would add +3" once iron is done, to tempt a push past it. */
function nextPrimaHint(): string {
  let z = IRON_Z + 1;
  while (z <= MAX_Z && s.runFound.includes(z)) z++;
  if (z > MAX_Z) return '';
  const where = z > ceiling(s) ? ` once ${STAGES.find((st) => st.ceiling >= z)?.name ?? 'a later stage'} is lit` : '';
  return ` <b>Next: ${symZ(z)} would add +${primaFor(z)}${where}.</b>`;
}
const stageEl = $('#stage');
let stageKey = '';
function renderStage(force = false) {
  const cur = STAGES[s.stage];
  const next = STAGES[s.stage + 1];
  const missing = missingForNextStage(s);
  const affordable = next ? s.light >= igniteCost(s) : false;
  const fuel = fuelCount(s);
  const nova = canSupernova(s);
  const key = `${s.stage}|${missing.length}|${affordable}|${fuel}|${nova}|${stardustFor(s)}|${s.order ? `${s.order.kind}${s.order.z}:${Math.floor(s.order.progress)}` : ''}`;
  if (!force && key === stageKey) return;
  stageKey = key;
  renderUpgrades(); // nursery notes depend on the stage
  let nextHTML = '<p class="s-next">The last stage. Every square of the table is within reach.</p>';
  if (next) {
    const req = missing.length
      ? `First discover every element up to ${nameZ(cur.ceiling)}. Missing: ${missing
          .slice(0, 6)
          .map(symZ)
          .join(', ')}${missing.length > 6 ? ` +${missing.length - 6} more` : ''}.`
      : fuel
        ? `Burns all ${fuel} ${nameZ(fuelZ(s))} on the board as fuel. Forges up to ${nameZ(next.ceiling)}.`
        : `Needs ${nameZ(fuelZ(s))} on the board to burn as fuel. Forges up to ${nameZ(next.ceiling)}.`;
    nextHTML = `<button id="ignite" class="ignite" ${missing.length || !affordable || !fuel ? 'disabled' : ''}>
      <span>Ignite ${next.name}</span><span class="u-cost">${fmt(igniteCost(s))} light</span></button>
      <p class="s-next">${req}</p>`;
  }
  // The run's goal (Calcination at iron) is always visible, with progress.
  const goalZ = 26;
  const forged = s.runFound.filter((z) => z <= goalZ).length;
  const atGoalStage = s.stage >= SUPERNOVA_STAGE;
  const goalMissing: number[] = [];
  for (let z = 1; z <= goalZ; z++) if (!s.runFound.includes(z)) goalMissing.push(z);
  const goalHTML = !atGoalStage ? '' : `<div class="goal">
      <div class="goal-head"><span>Goal: ${PRESTIGE.name}</span><span>${forged}/${goalZ}</span></div>
      <div class="bar goal-bar"><div style="width:${(forged / goalZ) * 100}%"></div></div>
      <p class="s-next">${atGoalStage
        ? goalMissing.length
          ? `Forge the rest up to iron (26) to unlock it. Missing: ${goalMissing.slice(0, 8).map(symZ).join(', ')}${goalMissing.length > 8 ? ` +${goalMissing.length - 8} more` : ''}.`
          : 'Ready. Calcinate now, or push further first for more prima materia.'
        : `Forge every element up to iron (26). Reach silicon burning to get there.`}</p>
    </div>`;
  const novaHTML = atGoalStage
    ? `<div class="nova"><button id="supernova" class="nova-btn" ${nova ? '' : 'disabled'}>${PRESTIGE.button} <span>+${stardustFor(s)} ${PRESTIGE.currency}</span></button>
        <p class="s-next">${PRESTIGE.blurb} Each element forged this star adds ${PRESTIGE.currency}: 1 up to iron (26), 3 from cobalt (27) to zirconium (40), 6 beyond. Each is worth +2% light forever.${nextPrimaHint()}</p></div>`
    : '';
  const pushFurther = atGoalStage && next ? `<p class="s-label further">Or push further</p>` : '';
  const ord = s.order;
  const orderHTML = ord
    ? `<div class="order"><div class="goal-head"><span><span class="s-label">Order</span> ${orderText(ord)}</span><span>${ord.kind === 'hold' ? `${Math.floor(ord.progress)}/${ord.need}s` : `${ord.progress}/${ord.need}`}</span></div>
        <div class="bar goal-bar"><div style="width:${(ord.progress / ord.need) * 100}%"></div></div>
        <p class="s-next">Optional. Pays ${fmt(ord.reward)} light toward the next ignition.</p></div>`
    : '';
  const o = currentOmen(s);
  const omenHTML = o ? `<div class="omen"><span class="s-label">Omen</span> <b>${o.name}.</b> ${o.text}</div>` : '';
  stageEl.innerHTML = `${omenHTML}${goalHTML}<div class="s-label">Stage ${s.stage + 1} of ${STAGES.length}${s.supernovae ? ` · Work ${s.supernovae + 1}` : ''}</div>
    <h2>${cur.name}</h2><p class="s-blurb">${cur.blurb} Fusion reaches ${nameZ(cur.ceiling)}.</p>${novaHTML}${pushFurther}${nextHTML}${orderHTML}`;
}
stageEl.addEventListener('click', (ev) => {
  if ((ev.target as HTMLElement).closest('#supernova')) {
    const gain = stardustFor(s);
    if (!confirm(`${PRESTIGE.button} for ${gain} ${PRESTIGE.currency}?\n\nYour board, light, upgrades and stages reset. The Grimoire${alembicUnlocked(s) ? ', the Alembic' : ''} and ${PRESTIGE.currency} stay.`)) return;
    const first = !alembicUnlocked(s);
    if (supernova(s)) {
      selected = -1;
      save(s);
      renderAll();
      toast(PRESTIGE.done(gain), 'arcane');
      const o = currentOmen(s);
      if (o) setTimeout(() => toast(`A new star, a new omen: ${o.name}. ${o.text}`, 'arcane'), first ? 2600 : 1200);
      if (first)
        setTimeout(() => toast('Something glints in the ash: an alembic. Drag atoms onto Distill to send them to it, then open the Alembic tab.', 'arcane'), 1200);
    }
    return;
  }
  if (!(ev.target as HTMLElement).closest('#ignite')) return;
  const burned = ignite(s);
  if (burned) {
    toast(`${STAGES[s.stage].name} ignites, burning ${burned} ${symZ(STAGES[s.stage].fuel)}. You can now forge up to ${nameZ(ceiling(s))}.`, 'good');
    renderBoard();
    renderStage(true);
    if (view === 'table') renderTable();
  }
});

// ---------- boosts (rituals) ----------
const boostsEl = $('#boosts');
function clock(ms: number): string {
  const sec = Math.ceil(ms / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
function renderBoosts() {
  const now = Date.now();
  const src = boostSource();
  if (!src) return;
  boostsEl.innerHTML = BOOSTS.map((d) => {
    const active = isActive(s.boosts, d.id, now);
    const wait = src.ignoreCooldown ? 0 : readyIn(s.boosts, d.id, now);
    const status = active
      ? `<span class="b-active">active · ${clock((s.boosts.activeUntil[d.id] ?? 0) - now)}</span>`
      : wait
        ? `<span class="b-wait">ready in ${clock(wait)}</span>`
        : `<span class="b-ready">${src.label}</span>`;
    return `<button class="boost${active ? ' on' : ''}" data-id="${d.id}" ${wait ? 'disabled' : ''}>
      <div class="u-head"><span class="u-name">${d.name}</span>${status}</div>
      <div class="u-desc">${d.effect}</div></button>`;
  }).join('');
}
let boostKey = '';
function refreshBoosts() {
  if (!boostSource()) return;
  const now = Date.now();
  const key = s.stage + ':' + BOOSTS.map((d) => `${Math.ceil(readyIn(s.boosts, d.id, now) / 1000)}|${Math.ceil(((s.boosts.activeUntil[d.id] ?? 0) - now) / 1000)}`).join(',');
  if (key !== boostKey) {
    boostKey = key;
    renderBoosts();
  }
}
boostsEl.addEventListener('click', async (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.boost');
  if (!b || b.disabled) return;
  const msg = await claim(s, b.dataset.id as BoostId);
  if (!msg) return;
  toast(msg, 'arcane');
  save(s);
  renderBoard();
  renderTableCount();
  refreshBoosts();
});

// ---------- upgrades ----------
/** "Now: X → Next: Y" line shared by every upgrade card. */
function effectHTML(effect: (l: number) => string, lvl: number, maxed: boolean): string {
  const now = effect(lvl);
  const next = maxed ? '' : effect(lvl + 1);
  return `<div class="u-eff">${now ? `<span>Now: <b>${now}</b></span>` : ''}${now && next ? '<span class="arrow">→</span>' : ''}${next ? `<span>Next: <b>${next}</b></span>` : ''}</div>`;
}
const upgradesEl = $('#upgrades');
function renderUpgrades() {
  upgradesEl.innerHTML = UPGRADES.map((u) => {
    const lvl = s.upgrades[u.id];
    const maxed = lvl >= u.max;
    const cost = u.cost(lvl);
    return `<button class="upgrade" data-id="${u.id}" ${maxed || s.light < cost ? 'disabled' : ''}>
      <div class="u-head"><span class="u-name">${u.name}</span><span class="u-lvl">${maxed ? 'MAX' : `Lv ${lvl}`}</span></div>
      <div class="u-desc">${u.blurb}${u.id === 'nursery' && lvl && spawnMax(lvl) > ceiling(s) ? `. ${STAGES[s.stage].name} holds them to ${nameZ(ceiling(s))} for now` : ''}</div>
      ${effectHTML(u.effect, lvl, maxed)}
      <div class="u-cost">${maxed ? '' : `${fmt(cost)} light`}</div>
    </button>`;
  }).join('');
}
upgradesEl.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.upgrade');
  if (!b) return;
  if (buy(s, b.dataset.id as never)) {
    renderUpgrades();
    renderPause();
    if (b.dataset.id === 'expand') renderBoard();
  }
});
function refreshUpgradeAffordability() {
  upgradesEl.querySelectorAll<HTMLButtonElement>('.upgrade').forEach((b) => {
    const u = UPGRADES.find((x) => x.id === b.dataset.id)!;
    const lvl = s.upgrades[u.id];
    b.disabled = lvl >= u.max || s.light < u.cost(lvl);
  });
}

// ---------- periodic table ----------
function renderTableCount() {
  $('#table-count').textContent = `${s.discovered.filter((z) => z <= MAX_Z).length}/118`;
}
function renderTable() {
  const found = new Set(s.discovered);
  const thisRun = new Set(s.runFound);
  const cells = ELEMENTS.map((e) => {
    const has = found.has(e.z);
    const remembered = has && !thisRun.has(e.z);
    const sealed = !has && e.z > ceiling(s);
    return `<div class="pt ${has ? `fam-${e.family} found${remembered ? ' remembered' : ''}` : sealed ? 'unknown sealed' : 'unknown'}" style="grid-row:${e.row};grid-column:${e.col};${has ? shadeStyle(e) : ''}" title="${has ? `${nameZ(e.z)}: ${fmt(atomRate(e.z, s))} light/s, fusing costs ${fmt(fusionCost(e.z))}` : `Element ${e.z}`}">
      <span class="z">${e.z}</span><span class="sym">${has ? e.symbol : ''}</span></div>`;
  });
  cells.push(
    `<div class="pt locked${s.seen119 ? ' stirring' : ''}" style="grid-row:8;grid-column:1" title="${s.seen119 ? 'It pushed back.' : 'There is no element 119.'}">
      <span class="z">119</span><span class="sym">?</span></div>`,
  );
  $('#ptable').innerHTML = cells.join('');
}

// ---------- automation ----------
const autoEl = $('#auto');
function toggleHTML(id: string, on: boolean, disabled = false) {
  return `<button class="switch${on ? ' on' : ''}" data-toggle="${id}" role="switch" aria-checked="${on}" ${disabled ? 'disabled' : ''}><span></span></button>`;
}
function renderAuto() {
  const hired = s.upgrades.apprentice > 0;
  const cap = Math.min(IRON_Z, ceiling(s));
  const options = [];
  for (let z = 2; z <= IRON_Z; z++)
    options.push(`<option value="${z}" ${z === Math.min(s.apprenticeMax, IRON_Z) ? 'selected' : ''}>${nameZ(z)}${z > cap ? ' 🔒' : ''}</option>`);
  autoEl.innerHTML = `
    <div class="auto-head">
      <p>Everything here runs on its own. Pause what you want to do by hand.</p>
      <button id="pause-all" class="ignite">${anyPaused(s) ? '▶ Resume all' : '⏸ Pause all'}</button>
    </div>
    <div class="auto-card">
      <div class="a-row"><div><b>Hydrogen condenser</b>
        <div class="u-desc">Adds an atom to the crucible every ${condenserInterval(s).toFixed(1)}s.</div></div>
        ${toggleHTML('condenser', !s.paused)}</div>
      ${s.upgrades.nursery > 0 ? `<div class="a-row a-setting"><span>Hydrogen (1) only <span class="u-desc">(ignore the stellar nursery)</span></span>${toggleHTML('pureH', s.pureHydrogen)}</div>` : ''}
    </div>
    <div class="auto-card${hired ? '' : ' locked'}">
      <div class="a-row"><div><b>Apprentice</b>
        <div class="u-desc">${hired ? `Fuses ${s.upgrades.apprentice >= UNEQUAL_LEVEL ? 'any valid pair' : 'identical pairs'} every ${apprenticeInterval(s.upgrades.apprentice).toFixed(1)}s, if you can afford it.${s.upgrades.apprentice < UNEQUAL_LEVEL ? ` Learns unequal pairs at level ${UNEQUAL_LEVEL}.` : ''}` : 'Hire an apprentice in the Workshop to unlock.'}</div></div>
        ${toggleHTML('apprentice', hired && !s.apprenticePaused, !hired)}</div>
      ${hired ? `<label class="a-row a-setting">Only fuse into elements up to
        <select id="appr-max">${options.join('')}</select></label>
        <div class="u-desc">Lower this to protect atoms you're saving as fuel.</div>
        ${s.upgrades.apprentice >= FOCUS_LEVEL
          ? `<label class="a-row a-setting">Focus
            <select id="appr-focus">${(
              [['lightest', 'Lightest first'], ['build', 'Build toward the stage limit'], ['missing', 'Fill missing elements']] as [ApprenticeFocus, string][]
            ).map(([v, l]) => `<option value="${v}" ${s.apprenticeFocus === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
          : `<div class="u-desc">Focus setting unlocks at apprentice level ${FOCUS_LEVEL}.</div>`}` : ''}
    </div>${alembicUnlocked(s) ? athanorCards() : ''}`;
}
function athanorCards(): string {
  const a = s.alembic;
  const d = a.upgrades.distiller;
  const elOpts = [...s.discovered].filter((z) => z <= 118).sort((x, y) => x - y)
    .map((z) => `<option value="${z}" ${z === a.distillZ ? 'selected' : ''}>${nameZ(z)}</option>`).join('');
  return `
    <div class="auto-card${d ? '' : ' locked'}">
      <div class="a-row"><div><b>Distiller</b>
        <div class="u-desc">${d ? `Sends one ${nameZ(a.distillZ)} from the crucible to the Alembic's shelf every ${distillInterval(d).toFixed(1)}s.` : 'Build a distiller in the Athanor (Alembic tab) to unlock.'}</div></div>
        ${toggleHTML('distiller', d > 0 && !a.distillerPaused, !d)}</div>
      ${d ? `<label class="a-row a-setting">Distill <select id="distill-z">${elOpts}</select></label>` : ''}
    </div>
    <div class="auto-card${a.upgrades.bellows ? '' : ' locked'}">
      <div class="a-row"><div><b>Bellows</b>
        <div class="u-desc">${a.upgrades.bellows ? 'Ignites the next stellar stage as soon as you can afford it.' : 'Build bellows in the Athanor (Alembic tab) to unlock.'}</div></div>
        ${toggleHTML('bellows', a.upgrades.bellows > 0 && !a.bellowsPaused, !a.upgrades.bellows)}</div>
    </div>${a.upgrades.craft ? `<p class="u-desc">Kept craft: the condenser and apprentice keep up to Lv ${keptLevels(a.upgrades.craft)} through ${PRESTIGE.name}.</p>` : ''}`;
}
autoEl.addEventListener('click', (ev) => {
  const target = ev.target as HTMLElement;
  if (target.closest('#pause-all')) setAllPaused(s, !anyPaused(s));
  const tg = target.closest<HTMLButtonElement>('[data-toggle]');
  if (tg && !tg.disabled) {
    if (tg.dataset.toggle === 'condenser') s.paused = !s.paused;
    if (tg.dataset.toggle === 'apprentice') s.apprenticePaused = !s.apprenticePaused;
    if (tg.dataset.toggle === 'pureH') s.pureHydrogen = !s.pureHydrogen;
    if (tg.dataset.toggle === 'distiller') s.alembic.distillerPaused = !s.alembic.distillerPaused;
    if (tg.dataset.toggle === 'bellows') s.alembic.bellowsPaused = !s.alembic.bellowsPaused;
  }
  if (target.closest('#pause-all') || tg) {
    save(s);
    renderPause();
  }
});
autoEl.addEventListener('change', (ev) => {
  const sel = ev.target as HTMLSelectElement;
  if (sel.id === 'appr-max') {
    s.apprenticeMax = Number(sel.value);
    save(s);
  }
  if (sel.id === 'distill-z') {
    s.alembic.distillZ = Number(sel.value);
    save(s);
  }
  if (sel.id === 'appr-focus') {
    s.apprenticeFocus = sel.value as ApprenticeFocus;
    save(s);
  }
});

// ---------- alembic (layer 1) ----------
const alembicEl = $('#alembic');
const shelfEl = $('#shelf');
const bondInfoEl = $('#bond-info');
const dissolveEl = $('#dissolve');
let aSelected = -1; // selected alembic cell
let shelfPick = 0; // element picked on the shelf, waiting for a cell

function setBondInfo(text: string, kind: '' | 'ok' | 'bad' = '') {
  bondInfoEl.textContent = text;
  bondInfoEl.className = `fuse-info ${kind}`;
}
function idleBondInfo() {
  const a = s.alembic;
  if (shelfPick) return setBondInfo(`${nameZ(shelfPick)} picked. Tap an empty cell to set it down.`);
  const sel = aSelected >= 0 ? a.board[aSelected] : undefined;
  if (sel?.length) {
    if (isSealed(sel)) return setBondInfo(`${compoundName(sel)} is sealed. Drop it on Dissolve to get its atoms back.`);
    const open = openHands(sel);
    if (!open) return setBondInfo(`${nameZ(sel[0])} has no hands and bonds with nothing.`);
    return setBondInfo(`${describeTile(sel)}: ${open} open hand${open === 1 ? '' : 's'}. Tap a partner to bond; seal it by adding atoms whose hands add up to ${open}.`);
  }
  if (!a.board.some((c) => c.length) && !Object.keys(a.shelf).length)
    return setBondInfo('The shelf is empty. Drop atoms on Distill in the crucible to send them here.');
  setBondInfo('Tap an atom on the shelf to set it in the alembic. Drag tiles together to bond them.');
}

function describeTile(atoms: number[]): string {
  if (atoms.length === 1) return nameZ(atoms[0]);
  return isSealed(atoms) ? compoundName(atoms) : `${formula(atoms)} (${openHands(atoms)} open)`;
}

function alembicTileHTML(atoms: number[]): string {
  if (atoms.length === 1) {
    const e = el(atoms[0]);
    const h = hands(e.z);
    return `<div class="tile fam-${e.family}" style="${shadeStyle(e)}"><span class="z">${e.z}</span><span class="sym">${e.symbol}</span><span class="hands">${h ? '•'.repeat(h) : '—'}</span></div>`;
  }
  if (isSealed(atoms)) {
    const named = NAMED[keyOf(atoms)];
    const perk = PERKS[keyOf(atoms)];
    return `<div class="tile sealed${perk ? ' perk' : ''}" title="${compoundName(atoms)}${perk ? `: ${perk.text}` : ''}"><span class="sym">${formula(atoms)}</span>${named ? `<span class="cname">${named.name}</span>` : ''}</div>`;
  }
  // fragment: colored by its heaviest atom
  const e = el(Math.max(...atoms));
  return `<div class="tile frag fam-${e.family}" style="${shadeStyle(e)}"><span class="sym">${formula(atoms)}</span><span class="hands">${'•'.repeat(openHands(atoms))}</span></div>`;
}

function renderShelf() {
  const a = s.alembic;
  const zs = Object.keys(a.shelf).map(Number).filter((z) => a.shelf[z] > 0).sort((x, y) => x - y);
  shelfEl.innerHTML = zs.length
    ? zs.map((z) => {
        const e = el(z);
        return `<button class="chip${shelfPick === z ? ' selected' : ''}" data-z="${z}" title="${nameZ(z)}: ${hands(z) || 'no'} hand${hands(z) === 1 ? '' : 's'}"><span class="g-sym fam-${e.family}" style="${shadeStyle(e)}">${e.symbol}</span><span class="dots">${'•'.repeat(hands(z)) || '–'}</span>×${a.shelf[z]}</button>`;
      }).join('')
    : '<span class="empty">Shelf empty</span>';
}

// ---------- alembic guide and hints ----------
const guideEl = $('#guide');
function atomCount(): { shelf: number; board: number; tiles: number } {
  const a = s.alembic;
  const shelf = Object.values(a.shelf).reduce((x, n) => x + n, 0);
  const board = a.board.reduce((x, c) => x + c.length, 0);
  return { shelf, board, tiles: a.board.filter((c) => c.length).length };
}
/** First-compound walkthrough. Each step is read off the state, so it can't get stuck. */
function renderGuide() {
  const a = s.alembic;
  if (a.guideDone) return guideEl.toggleAttribute('hidden', true);
  const { shelf, board, tiles } = atomCount();
  let step: number;
  let html: string;
  if (a.compounds.length) {
    step = 4;
    const first = a.compounds[0].split(',').map(Number);
    html = `<b>Sealed: ${compoundName(first)}.</b> It gives off essence for as long as it sits in the alembic. Spend essence in the Athanor. The notes below list what else you can make from elements you know; there's more to find than they say.
      <br><button id="guide-done">Got it</button>`;
  } else if (tiles >= 2) {
    step = 3;
    html = `Each dot on a tile is a <b>hand</b>. Hydrogen (1) has one, oxygen (8) two, carbon (6) four. <b>Drag one tile onto another</b> to join hands. When no hands are left open, the atoms seal into a compound.`;
  } else if (shelf + board >= 2) {
    step = 2;
    html = `<b>Tap an atom on the shelf, then tap an empty cell</b> to set it down (or tap the atom twice). Set down two atoms. Two hydrogen (1) will do.`;
  } else {
    step = 1;
    html = `The alembic bonds atoms into compounds. First stock its shelf: in the <b>Crucible</b>, drag atoms onto <b>Distill</b> (beside Release). Two hydrogen (1) are enough to start.`;
  }
  guideEl.innerHTML = `<div class="g-step">The Alembic · step ${step} of 4</div>${html}`;
  guideEl.toggleAttribute('hidden', false);
}
guideEl.addEventListener('click', (ev) => {
  if (!(ev.target as HTMLElement).closest('#guide-done')) return;
  s.alembic.guideDone = true;
  save(s);
  renderGuide();
});

/**
 * Recipe notes fill in as you learn: a rumor (the name and its heaviest ingredient) once you've
 * forged that element, a clue (every ingredient, no amounts) once you've had them all in one
 * fragment, and the full formula once sealed. Only a few rumors show at a time, lightest first.
 */
const MAX_RUMORS = 3;
function renderNotes() {
  const a = s.alembic;
  const forged = new Set(s.discovered);
  const recipes = Object.keys(NAMED)
    .map((k) => k.split(',').map(Number))
    .sort((x, y) => Math.max(...x) - Math.max(...y) || x.length - y.length || baseEssence(x) - baseEssence(y));
  const listOf = (zs: string[]) => (zs.length === 1 ? `${zs[0]} alone` : `${zs.slice(0, -1).join(', ')} and ${zs[zs.length - 1]}`);
  let rumors = 0;
  const clues: string[] = [];
  const hints: string[] = [];
  const done: string[] = [];
  for (const atoms of recipes) {
    const key = keyOf(atoms);
    const name = NAMED[key].name;
    const wide = atoms.length > vesselMax(a) ? ' · needs a wider vessel' : '';
    if (a.compounds.includes(key)) {
      done.push(`<li class="done"><span class="n-name">${name}</span> <span class="n-how">${formula(atoms)}${PERKS[key] ? ` · ${PERKS[key].text}` : ''}</span></li>`);
    } else if (a.clues.includes(key)) {
      clues.push(`<li class="clue"><span class="n-name">${name}</span> <span class="n-how">from ${listOf([...new Set(atoms)].map(symZ))}${wide}</span></li>`);
    } else if (forged.has(Math.max(...atoms)) && rumors < MAX_RUMORS) {
      rumors++;
      hints.push(`<li class="rumor"><span class="n-name">${name}</span> <span class="n-how">something of ${nameZ(Math.max(...atoms))}…${wide}</span></li>`);
    }
  }
  for (const k of a.compounds.filter((k) => !NAMED[k]))
    done.push(`<li class="done"><span class="n-name">${formula(k.split(',').map(Number))}</span> <span class="n-how">your own find</span></li>`);
  const items = [...clues, ...hints, ...done];
  if (!items.length) return ($('#notes').innerHTML = '');
  $('#notes').innerHTML = `<h3>Notes in the margin</h3>
    <p>Half-remembered recipes. A rumor names one ingredient. Bond a fragment of just the right elements and the note names them all, but never how many: count the hands.</p>
    <ul>${items.join('')}</ul>`;
}

function markBondPartners(from: number) {
  s.alembic.board.forEach((c, i) => {
    if (i !== from && c.length && canBond(s.alembic, from, i)?.ok) alembicEl.children[i]?.classList.add('can');
  });
}

function renderAlembicBoard(flash: number[] = [], kind = 'pop') {
  const a = s.alembic;
  alembicEl.style.setProperty('--n', String(a.size));
  alembicEl.innerHTML = a.board
    .map((c, i) => `<div class="cell${i === aSelected ? ' selected' : ''}" data-i="${i}">${c.length ? alembicTileHTML(c) : ''}</div>`)
    .join('');
  for (const i of flash) alembicEl.children[i]?.firstElementChild?.classList.add(kind);
  if (aSelected >= 0) markBondPartners(aSelected);
  $('#vessel-note').textContent = `Compounds hold up to ${vesselMax(a)} atoms.`;
  const perks = activePerks(a);
  $('#perks').innerHTML = perks.length
    ? `<span class="s-label">Perks</span> ${perks.map(({ key, perk }) => `<span class="perk-chip" title="${NAMED[key]?.name ?? ''}">${perk.text}</span>`).join('')}`
    : a.compounds.some((k) => PERKS[k]) ? '<span class="s-label">Perks</span> <span class="hint">Seal a named compound to gain its perk while it stays here.</span>' : '';
  renderGuide();
  if (!aDrag) idleBondInfo();
}

function renderAlembicUpgrades() {
  const a = s.alembic;
  $('#alembic-upgrades').innerHTML = ALEMBIC_UPGRADES.filter((u) => upgradeVisible(a, u.id)).map((u) => {
    const lvl = a.upgrades[u.id];
    const maxed = lvl >= u.max;
    const cost = u.cost(lvl);
    return `<button class="upgrade" data-aid="${u.id}" ${maxed || a.essence < cost ? 'disabled' : ''}>
      <div class="u-head"><span class="u-name">${u.name}</span><span class="u-lvl">${maxed ? 'MAX' : `Lv ${lvl}`}</span></div>
      <div class="u-desc">${u.blurb}</div>
      ${effectHTML(u.effect, lvl, maxed)}
      <div class="u-cost">${maxed ? '' : `${fmt(cost)} essence`}</div>
    </button>`;
  }).join('');
}
function refreshAlembicAffordability() {
  const a = s.alembic;
  document.querySelectorAll<HTMLButtonElement>('#alembic-upgrades .upgrade').forEach((b) => {
    const u = ALEMBIC_UPGRADES.find((x) => x.id === b.dataset.aid)!;
    const lvl = a.upgrades[u.id];
    b.disabled = lvl >= u.max || a.essence < u.cost(lvl);
  });
}
$('#alembic-upgrades').addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.upgrade');
  if (!b) return;
  const bought = b.dataset.aid;
  const hadCraft = s.alembic.upgrades.craft;
  if (buyAlembic(s.alembic, bought as never)) {
    if (bought === 'pelican')
      toast('The Pelican is full and sealed. Its contents wait for the Art of Dissolution, the next operation, which is not yet written.', 'arcane');
    if (bought === 'craft' && hadCraft + 1 === ALEMBIC_UPGRADES.find((u) => u.id === 'craft')!.max)
      setTimeout(() => toast('Your craft is complete. Something new waits in the Athanor.', 'arcane'), 400);
    save(s);
    renderAlembic();
    renderPause();
  }
});

function renderAlembic() {
  renderShelf();
  renderAlembicBoard();
  renderAlembicUpgrades();
  renderNotes();
}

shelfEl.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('.chip');
  if (!b) return;
  const z = Number(b.dataset.z);
  aSelected = -1;
  // tapping a chip twice drops it into the first empty cell
  if (shelfPick === z) {
    shelfPick = 0;
    if (place(s.alembic, z) < 0) toast('The alembic is full. Dissolve something to make room.', 'warn');
  } else shelfPick = z;
  renderShelf();
  renderAlembicBoard();
});

function onBond(from: number, to: number) {
  const a = s.alembic;
  const res = bond(a, from, to);
  if (!res) return;
  if (!res.ok) {
    toast(
      res.reason === 'sealed' ? 'A sealed compound has no hands left to bond.'
      : res.reason === 'inert' ? 'Nothing to hold on to: one side has no open hands.'
      : `Too many atoms. This vessel holds ${vesselMax(a)}.`,
      'warn',
    );
    alembicEl.children[to]?.firstElementChild?.classList.add('shake');
    return;
  }
  if (res.sealed) {
    const named = NAMED[keyOf(res.atoms)];
    if (res.firstEver) {
      toast(`New compound: ${compoundName(res.atoms)}${named ? ` (${formula(res.atoms)})` : ''}. +${fmt(discoveryEssence(res.atoms))} essence`, 'good');
      if (named?.lore) setTimeout(() => toast(named.lore!, 'arcane'), 700);
      const perk = PERKS[keyOf(res.atoms)];
      if (perk) setTimeout(() => toast(`While ${compoundName(res.atoms)} stays in the alembic: ${perk.text}.`, 'good'), 1400);
    } else toast(`${compoundName(res.atoms)} sealed.`, 'info');
  }
  renderShelf();
  renderAlembicBoard([to], res.firstEver ? 'discover' : 'pop');
  if (res.clues?.length) {
    const k = res.clues[0];
    if (!res.firstEver || k !== keyOf(res.atoms))
      setTimeout(() => toast(`The ink is fresh: a note on ${NAMED[k].name} now names every ingredient.`, 'arcane'), res.sealed ? 900 : 0);
  }
  if (res.firstEver || res.clues?.length) renderNotes();
  save(s);
}

function onAlembicMove(from: number, to: number) {
  const a = s.alembic;
  a.board[to] = a.board[from];
  a.board[from] = [];
  renderAlembicBoard([to]);
}

function doDissolve(i: number) {
  const atoms = dissolve(s.alembic, i);
  if (atoms.length > 1) toast(`${describeTile(atoms)} dissolves back onto the shelf.`, 'info');
  renderShelf();
  renderAlembicBoard();
}
dissolveEl.addEventListener('click', () => {
  if (aSelected < 0) return toast('Drag a tile here, or tap a tile and then tap here, to dissolve it.', 'info');
  const i = aSelected;
  aSelected = -1;
  doDissolve(i);
});

function describeBond(from: number, to: number) {
  const res = canBond(s.alembic, from, to);
  if (!res) return idleBondInfo();
  const lhs = `${describeTile(s.alembic.board[from])} + ${describeTile(s.alembic.board[to])}`;
  if (!res.ok)
    return setBondInfo(
      res.reason === 'sealed' ? `${lhs}: a sealed compound won't bond.`
      : res.reason === 'inert' ? `${lhs}: no open hands to join.`
      : `${lhs}: more than ${vesselMax(s.alembic)} atoms.`,
      'bad',
    );
  if (res.sealed)
    return setBondInfo(`${lhs} → seals ${compoundName(res.atoms)}${res.firstEver ? ' (new!)' : ''} · ${fmt(baseEssence(res.atoms) * alembicMultiplier(s))} essence/s`, 'ok');
  setBondInfo(`${lhs} → ${formula(res.atoms)}, ${openHands(res.atoms)} hand${openHands(res.atoms) === 1 ? '' : 's'} still open`, 'ok');
}

let aDrag: { from: number; ghost: HTMLElement; startX: number; startY: number; moved: boolean; over: number } | null = null;
function aCellAt(x: number, y: number): number {
  const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('.cell');
  return hit && alembicEl.contains(hit) ? Number(hit.dataset.i) : -1;
}
const overDissolve = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest('#dissolve');

alembicEl.addEventListener('pointerdown', (ev) => {
  const cell = (ev.target as HTMLElement).closest<HTMLElement>('.cell');
  if (!cell) return;
  const i = Number(cell.dataset.i);
  if (!s.alembic.board[i].length) return;
  ev.preventDefault();
  const tile = cell.firstElementChild as HTMLElement;
  const ghost = tile.cloneNode(true) as HTMLElement;
  const r = tile.getBoundingClientRect();
  ghost.classList.add('ghost');
  ghost.style.width = `${r.width}px`;
  ghost.style.height = `${r.height}px`;
  ghost.style.left = `${ev.clientX - r.width / 2}px`;
  ghost.style.top = `${ev.clientY - r.height / 2}px`;
  aDrag = { from: i, ghost, startX: ev.clientX, startY: ev.clientY, moved: false, over: -1 };
});
window.addEventListener('pointermove', (ev) => {
  if (!aDrag) return;
  if (!aDrag.moved && Math.hypot(ev.clientX - aDrag.startX, ev.clientY - aDrag.startY) > 6) {
    aDrag.moved = true;
    document.body.append(aDrag.ghost);
    (alembicEl.children[aDrag.from] as HTMLElement).classList.add('lifted');
    markBondPartners(aDrag.from);
  }
  if (!aDrag.moved) return;
  const w = aDrag.ghost.offsetWidth;
  aDrag.ghost.style.left = `${ev.clientX - w / 2}px`;
  aDrag.ghost.style.top = `${ev.clientY - w / 2}px`;
  dissolveEl.classList.toggle('hot', overDissolve(ev.clientX, ev.clientY));
  const over = aCellAt(ev.clientX, ev.clientY);
  if (over !== aDrag.over) {
    aDrag.over = over;
    alembicEl.querySelectorAll('.over').forEach((p) => p.classList.remove('over'));
    if (over >= 0 && over !== aDrag.from && s.alembic.board[over].length) {
      (alembicEl.children[over] as HTMLElement).classList.add('over');
      describeBond(aDrag.from, over);
    } else setBondInfo(`Moving ${describeTile(s.alembic.board[aDrag.from])}`);
  }
});
window.addEventListener('pointerup', (ev) => {
  if (!aDrag) return;
  const d = aDrag;
  aDrag = null;
  d.ghost.remove();
  dissolveEl.classList.remove('hot');
  if (d.moved) {
    aSelected = -1;
    if (overDissolve(ev.clientX, ev.clientY)) return doDissolve(d.from);
    const to = aCellAt(ev.clientX, ev.clientY);
    if (to < 0 || to === d.from) return renderAlembicBoard();
    if (s.alembic.board[to].length) onBond(d.from, to);
    else onAlembicMove(d.from, to);
    return;
  }
  // tap on a tile
  shelfPick = 0;
  if (aSelected < 0) aSelected = d.from;
  else if (aSelected === d.from) aSelected = -1;
  else {
    const from = aSelected;
    aSelected = -1;
    renderShelf();
    return onBond(from, d.from);
  }
  renderShelf();
  renderAlembicBoard();
});
window.addEventListener('pointercancel', () => {
  if (!aDrag) return;
  aDrag.ghost.remove();
  aDrag = null;
  renderAlembicBoard();
});
// tapping an empty cell places the picked shelf atom, or moves the selected tile
alembicEl.addEventListener('click', (ev) => {
  const cell = (ev.target as HTMLElement).closest<HTMLElement>('.cell');
  if (!cell) return;
  const i = Number(cell.dataset.i);
  if (s.alembic.board[i].length) return;
  if (shelfPick) {
    const z = shelfPick;
    if (place(s.alembic, z, i) >= 0) {
      if (!s.alembic.shelf[z]) shelfPick = 0;
      renderShelf();
      renderAlembicBoard([i], 'spawn');
    }
  } else if (aSelected >= 0) {
    const from = aSelected;
    aSelected = -1;
    onAlembicMove(from, i);
  }
});

// ---------- grimoire ----------
function compoundEntries(): string {
  const a = s.alembic;
  if (!a.compounds.length) return '';
  const items = a.compounds
    .map((k) => k.split(',').map(Number))
    .sort((x, y) => baseEssence(x) - baseEssence(y))
    .map((atoms) => {
      const named = NAMED[keyOf(atoms)];
      return `<li><span class="g-compound">${formula(atoms)}</span><div><b>${compoundName(atoms)}</b>
        <div class="g-stats">${fmt(baseEssence(atoms) * alembicMultiplier(s))} essence/s each${PERKS[keyOf(atoms)] ? ` · perk: ${PERKS[keyOf(atoms)].text}` : ''}</div>${named?.lore ? `<p>${named.lore}</p>` : ''}</div></li>`;
    });
  return `<h3>Compounds recorded</h3><ul class="g-list">${items.join('')}</ul>`;
}

function renderGrimoire() {
  const entries = [...s.discovered].sort((a, b) => a - b).map((z) => {
    const e = el(z);
    const onBoard = s.board.filter((x) => x === z).length;
    const stats = [
      `${fmt(atomRate(z, s))} light/s each`,
      z > 1 ? `fusing one costs ${fmt(fusionCost(z))}` : 'condensed from nothing',
      onBoard ? `${onBoard} on the board` : '',
    ].filter(Boolean).join(' · ');
    return `<li><span class="g-sym fam-${e.family}" style="${shadeStyle(e)}">${e.symbol}</span><div><b>${e.z}. ${e.name}</b>
      <div class="g-stats">${stats}</div>${LORE[z] ? `<p>${LORE[z]}</p>` : ''}</div></li>`;
  });
  $('#grimoire').innerHTML = `
    <article class="page first">
      <p class="hand">The first page was already written when you found this book.</p>
      <p class="hand">"Start with the smallest thing. Fuse. When the table runs out, do not stop."</p>
      <p class="hand sig">The signature is smudged, but the hand looks familiar.</p>
    </article>
    <article class="page">
      <h3>Elements recorded</h3>
      <ul class="g-list">${entries.join('')}</ul>${compoundEntries()}
      <p class="stats">${s.supernovae ? `${PRESTIGE.count}: ${s.supernovae} · ${PRESTIGE.currency[0].toUpperCase() + PRESTIGE.currency.slice(1)}: ${fmt(s.stardust)} (+${Math.round((stardustBonus(s) - 1) * 100)}% light) · ` : ''}Fusions performed: ${fmt(s.fusions)} · Light gathered: ${fmt(s.totalLight)}</p>
      <button id="reset" class="danger">Erase the crucible and start over</button>
    </article>`;
  $('#reset').addEventListener('click', () => {
    if (!confirm('Erase all progress? This cannot be undone.')) return;
    localStorage.removeItem(SAVE_KEY);
    s = newState();
    selected = -1;
    renderAll();
  });
}

// ---------- main loop ----------
const lightEl = $('#light');
const rateEl = $('#rate');
const barEl = $('#spawn-bar > div');
const pauseEl = $<HTMLButtonElement>('#pause');
function renderPause() {
  pauseEl.textContent = s.paused ? '▶ Resume' : '⏸ Pause';
  pauseEl.classList.toggle('on', s.paused);
  $('#auto-flag').textContent = anyPaused(s) ? '⏸' : '';
  if (view === 'auto') renderAuto();
}
pauseEl.addEventListener('click', () => {
  s.paused = !s.paused;
  renderPause();
  save(s);
});
const etaEl = $('#spawn-eta');
const essenceEl = $('#essence');
const essenceRateEl = $('#essence-rate');
let last = performance.now();
let lastSave = Date.now();
let lastUpgradeRefresh = 0;
let lastGrimoire = 0;

function frame(now: number) {
  const dt = Math.min(1, (now - last) / 1000);
  last = now;
  const before = s.discovered.length;
  const { spawned, apprenticed, distilled, ignited, orderDone } = tick(s, dt);
  if (orderDone) toast(`Order fulfilled: ${orderText(orderDone)}. +${fmt(orderDone.reward)} light`, 'good');
  if (!drag && (spawned.length || apprenticed.length || distilled.length || ignited)) {
    if (s.discovered.length !== before) renderTableCount();
    renderBoard(apprenticed.length ? apprenticed : spawned, apprenticed.length ? 'pop' : 'spawn');
  }
  if (ignited) {
    toast(`The bellows roar: ${STAGES[s.stage].name} ignites. You can now forge up to ${nameZ(ceiling(s))}.`, 'good');
    renderStage(true);
  }
  if (distilled.length && view === 'alembic') renderShelf();
  lightEl.textContent = fmt(s.light);
  rateEl.textContent = `+${fmt(totalRate(s))}/s`;
  const interval = condenserInterval(s);
  const full = s.board.every((z) => z);
  barEl.style.width = full ? '100%' : `${Math.min(100, (s.spawnClock / interval) * 100)}%`;
  barEl.parentElement!.classList.toggle('full', full);
  barEl.parentElement!.classList.toggle('paused', s.paused);
  etaEl.textContent = s.paused ? 'Paused' : full ? 'Crucible full' : `next atom in ${Math.max(0, interval - s.spawnClock).toFixed(1)}s`;
  if (now - lastUpgradeRefresh > 250) {
    lastUpgradeRefresh = now;
    refreshUpgradeAffordability();
    renderStage();
    if (alembicUnlocked(s)) {
      essenceEl.textContent = fmt(s.alembic.essence);
      $('#essence-h').textContent = fmt(s.alembic.essence);
      essenceRateEl.textContent = `+${fmt(alembicRate(s))}/s`;
      if (view === 'alembic') refreshAlembicAffordability();
    }
    refreshBoosts();
    if (view === 'grimoire' && now - lastGrimoire > 2000) {
      lastGrimoire = now;
      renderGrimoire();
    }
    // keep the fusion banner current while an atom is held over a partner
    if (drag?.moved && drag.over >= 0) setPreview(drag.over);
    else if (!drag) idleInfo();
  }
  if (Date.now() - lastSave > 5000) {
    lastSave = Date.now();
    save(s);
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(s);
  else {
    // catch up on time spent hidden, at the offline rate, by reloading the save
    const r = load();
    s = r.state;
    if (r.offlineGain) toast(`While you were away (${fmtTime(r.offlineSec)}): +${fmt(r.offlineGain)} light${r.offlineEssence ? `, +${fmt(r.offlineEssence)} essence` : ''}`, 'good');
    last = performance.now();
    renderAll();
  }
});
window.addEventListener('pagehide', () => save(s));

function renderAll() {
  const unlocked = alembicUnlocked(s);
  $('#tab-alembic').toggleAttribute('hidden', !unlocked);
  $('#essence-top').toggleAttribute('hidden', !unlocked);
  $('#tab-alembic').classList.toggle('new', unlocked && !s.alembic.visited);
  distillEl.toggleAttribute('hidden', !unlocked);
  if (!unlocked && view === 'alembic') ($('.tab[data-view="lab"]') as HTMLButtonElement).click();
  if (view === 'alembic') renderAlembic();
  if (view === 'auto') renderAuto();
  renderBoard();
  renderStage(true);
  renderBoosts();
  renderPause();
  renderUpgrades();
  renderTableCount();
  if (view === 'table') renderTable();
  if (view === 'grimoire') renderGrimoire();
}

// Rituals only exist in dev mode or with an ad source
document.querySelector('#rituals')!.toggleAttribute('hidden', !boostSource());
document.querySelector('#devtools')!.toggleAttribute('hidden', !devMode);
// Dev-only: fast-forward active play (condenser, apprentice, light) to test pacing.
$('#devtools').addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.skip) {
    const total = Number(b.dataset.skip);
    for (let t = 0; t < total; t++) tick(s, 1);
    toast(`Skipped ${fmtTime(total)} of active time.`, 'arcane');
  }
  if (b.dataset.light) s.light = Math.max(1, s.light) * Number(b.dataset.light);
  save(s);
  renderAll();
});
if (devMode) toast('Dev mode: rituals are free and ignore cooldowns. Open with ?dev=0 to turn off.', 'arcane');
renderAll();
if (loaded.offlineGain)
  toast(`While you were away (${fmtTime(loaded.offlineSec)}): +${fmt(loaded.offlineGain)} light${loaded.offlineEssence ? `, +${fmt(loaded.offlineEssence)} essence` : ''}`, 'good');
else if (s.fusions === 0) toast('Hydrogen (1) condenses on its own. Drag one hydrogen onto another.', 'info');
requestAnimationFrame(frame);

