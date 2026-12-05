import './style.css';
import { ELEMENTS, IRON as IRON_Z, LORE, MAX_Z, el, shadeStyle } from './elements';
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
  spawnInterval,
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
} from './game';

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
  if (!drag) idleInfo();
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
      toast(`${STAGES[s.stage].name} can't forge ${el(res.z).name}. Ignite the next stage.`, 'warn');
    else toast(`Forging ${el(res.z).name} needs ${fmt(res.need!)} light.`, 'warn');
    boardEl.children[to]?.firstElementChild?.classList.add('shake');
    return;
  }
  const e = el(res.z);
  if (res.firstEver) {
    toast(`New element: ${e.name} (${e.symbol}). +${fmt(discoveryBonus(res.z))} light`, 'good');
    if (LORE[res.z]) setTimeout(() => toast(LORE[res.z], 'arcane'), 700);
  } else if (res.discovered) {
    toast(`${e.name} forged again this run. +${fmt(discoveryBonus(res.z))} light`, 'good');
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
function doRelease(i: number) {
  const z = s.board[i];
  const v = release(s, i);
  if (v) toast(`Released ${el(z).name}. +${fmt(v)} light`, 'info');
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
    setInfo(`${el(s.board[selected]).name} selected. Tap a partner to fuse, or an empty cell to move.`);
  else setInfo('Drag an atom onto another to fuse.');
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
  const lhs = `${el(a).symbol} + ${el(b).symbol}`;
  if (res.ok) return setInfo(`${lhs} → ${el(res.z).name}${res.firstEver ? ' (new!)' : res.discovered ? ' (new this run)' : ''} · costs ${fmt(res.cost)} light`, 'ok');
  const why =
    res.reason === '119' ? `${lhs} → ??? Something pushes back.`
    : res.reason === 'beyond' ? `${lhs} → Z ${res.z}. Nothing exists out there.`
    : res.reason === 'balance' ? `${lhs}: too lopsided. Partners must be at least half the size.`
    : res.reason === 'stage' ? `${lhs} → ${el(res.z).name}: locked until the next stellar stage.`
    : `${lhs} → ${el(res.z).name}: needs ${fmt(res.need!)} light${etaFor(res.need!)}.`;
  setInfo(why, 'bad');
}

function setPreview(i: number) {
  boardEl.querySelectorAll('.over').forEach((p) => p.classList.remove('over'));
  if (!drag || i < 0 || i === drag.from || !s.board[i]) {
    if (drag) setInfo(`Moving ${el(s.board[drag.from]).name}`);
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
  }
  if (!drag.moved) return;
  const w = drag.ghost.offsetWidth;
  drag.ghost.style.left = `${ev.clientX - w / 2}px`;
  drag.ghost.style.top = `${ev.clientY - w / 2}px`;
  releaseEl.classList.toggle('hot', overRelease(ev.clientX, ev.clientY));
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
  if (d.moved) {
    selected = -1;
    if (overRelease(ev.clientX, ev.clientY)) return doRelease(d.from);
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
const stageEl = $('#stage');
let stageKey = '';
function renderStage(force = false) {
  const cur = STAGES[s.stage];
  const next = STAGES[s.stage + 1];
  const missing = missingForNextStage(s);
  const affordable = next ? s.light >= next.cost : false;
  const fuel = fuelCount(s);
  const nova = canSupernova(s);
  const key = `${s.stage}|${missing.length}|${affordable}|${fuel}|${nova}|${stardustFor(s)}`;
  if (!force && key === stageKey) return;
  stageKey = key;
  let nextHTML = '<p class="s-next">The last stage. Every square of the table is within reach.</p>';
  if (next) {
    const req = missing.length
      ? `First discover every element up to ${el(cur.ceiling).name}. Missing: ${missing
          .slice(0, 6)
          .map((z) => el(z).symbol)
          .join(', ')}${missing.length > 6 ? ` +${missing.length - 6} more` : ''}.`
      : fuel
        ? `Burns all ${fuel} ${el(fuelZ(s)).name} on the board as fuel. Forges up to ${el(next.ceiling).name}.`
        : `Needs ${el(fuelZ(s)).name} on the board to burn as fuel. Forges up to ${el(next.ceiling).name}.`;
    nextHTML = `<button id="ignite" class="ignite" ${missing.length || !affordable || !fuel ? 'disabled' : ''}>
      <span>Ignite ${next.name}</span><span class="u-cost">${fmt(next.cost)} light</span></button>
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
          ? `Forge the rest up to iron to unlock it. Missing: ${goalMissing.slice(0, 8).map((z) => el(z).symbol).join(', ')}${goalMissing.length > 8 ? ` +${goalMissing.length - 8} more` : ''}.`
          : 'Ready. Calcinate now, or push further first for more prima materia.'
        : `Forge every element up to iron. Reach silicon burning to get there.`}</p>
    </div>`;
  const novaHTML = atGoalStage
    ? `<div class="nova"><button id="supernova" class="nova-btn" ${nova ? '' : 'disabled'}>${PRESTIGE.button} <span>+${stardustFor(s)} ${PRESTIGE.currency}</span></button>
        <p class="s-next">${PRESTIGE.blurb} One ${PRESTIGE.currency} per element forged this run, each worth +2% light forever.</p></div>`
    : '';
  const pushFurther = atGoalStage && next ? `<p class="s-label further">Or push further</p>` : '';
  stageEl.innerHTML = `${goalHTML}<div class="s-label">Stage ${s.stage + 1} of ${STAGES.length}${s.supernovae ? ` · Work ${s.supernovae + 1}` : ''}</div>
    <h2>${cur.name}</h2><p class="s-blurb">${cur.blurb} Fusion reaches ${el(cur.ceiling).name} (${cur.ceiling}).</p>${novaHTML}${pushFurther}${nextHTML}`;
}
stageEl.addEventListener('click', (ev) => {
  if ((ev.target as HTMLElement).closest('#supernova')) {
    const gain = stardustFor(s);
    if (!confirm(`${PRESTIGE.button} for ${gain} ${PRESTIGE.currency}?\n\nYour board, light, upgrades and stages reset. The Grimoire and ${PRESTIGE.currency} stay.`)) return;
    if (supernova(s)) {
      selected = -1;
      save(s);
      renderAll();
      toast(PRESTIGE.done(gain), 'arcane');
    }
    return;
  }
  if (!(ev.target as HTMLElement).closest('#ignite')) return;
  const burned = ignite(s);
  if (burned) {
    toast(`${STAGES[s.stage].name} ignites, burning ${burned} ${el(STAGES[s.stage].fuel).symbol}. You can now forge up to ${el(ceiling(s)).name}.`, 'good');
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
const upgradesEl = $('#upgrades');
function renderUpgrades() {
  upgradesEl.innerHTML = UPGRADES.map((u) => {
    const lvl = s.upgrades[u.id];
    const maxed = lvl >= u.max;
    const cost = u.cost(lvl);
    return `<button class="upgrade" data-id="${u.id}" ${maxed || s.light < cost ? 'disabled' : ''}>
      <div class="u-head"><span class="u-name">${u.name}</span><span class="u-lvl">${maxed ? 'MAX' : `Lv ${lvl}`}</span></div>
      <div class="u-desc">${u.describe(lvl)}</div>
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
    return `<div class="pt ${has ? `fam-${e.family} found${remembered ? ' remembered' : ''}` : sealed ? 'unknown sealed' : 'unknown'}" style="grid-row:${e.row};grid-column:${e.col};${has ? shadeStyle(e) : ''}" title="${has ? `${e.name}: ${fmt(atomRate(e.z, s))} light/s, fusing costs ${fmt(fusionCost(e.z))}` : `Element ${e.z}`}">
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
    options.push(`<option value="${z}" ${z === Math.min(s.apprenticeMax, IRON_Z) ? 'selected' : ''}>${el(z).name} (${z})${z > cap ? ' 🔒' : ''}</option>`);
  autoEl.innerHTML = `
    <div class="auto-head">
      <p>Everything here runs on its own. Pause what you want to do by hand.</p>
      <button id="pause-all" class="ignite">${anyPaused(s) ? '▶ Resume all' : '⏸ Pause all'}</button>
    </div>
    <div class="auto-card">
      <div class="a-row"><div><b>Hydrogen condenser</b>
        <div class="u-desc">Adds an atom to the crucible every ${spawnInterval(s.upgrades.condenser).toFixed(1)}s.</div></div>
        ${toggleHTML('condenser', !s.paused)}</div>
      ${s.upgrades.nursery > 0 ? `<div class="a-row a-setting"><span>Hydrogen only <span class="u-desc">(ignore the stellar nursery)</span></span>${toggleHTML('pureH', s.pureHydrogen)}</div>` : ''}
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
    </div>`;
}
autoEl.addEventListener('click', (ev) => {
  const target = ev.target as HTMLElement;
  if (target.closest('#pause-all')) setAllPaused(s, !anyPaused(s));
  const tg = target.closest<HTMLButtonElement>('[data-toggle]');
  if (tg && !tg.disabled) {
    if (tg.dataset.toggle === 'condenser') s.paused = !s.paused;
    if (tg.dataset.toggle === 'apprentice') s.apprenticePaused = !s.apprenticePaused;
    if (tg.dataset.toggle === 'pureH') s.pureHydrogen = !s.pureHydrogen;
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
  if (sel.id === 'appr-focus') {
    s.apprenticeFocus = sel.value as ApprenticeFocus;
    save(s);
  }
});

// ---------- grimoire ----------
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
      <ul class="g-list">${entries.join('')}</ul>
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
let last = performance.now();
let lastSave = Date.now();
let lastUpgradeRefresh = 0;
let lastGrimoire = 0;

function frame(now: number) {
  const dt = Math.min(1, (now - last) / 1000);
  last = now;
  const before = s.discovered.length;
  const { spawned, apprenticed } = tick(s, dt);
  if (!drag && (spawned.length || apprenticed.length)) {
    if (s.discovered.length !== before) renderTableCount();
    renderBoard(apprenticed.length ? apprenticed : spawned, apprenticed.length ? 'pop' : 'spawn');
  }
  lightEl.textContent = fmt(s.light);
  rateEl.textContent = `+${fmt(totalRate(s))}/s`;
  const interval = spawnInterval(s.upgrades.condenser);
  const full = s.board.every((z) => z);
  barEl.style.width = full ? '100%' : `${Math.min(100, (s.spawnClock / interval) * 100)}%`;
  barEl.parentElement!.classList.toggle('full', full);
  barEl.parentElement!.classList.toggle('paused', s.paused);
  etaEl.textContent = s.paused ? 'Paused' : full ? 'Crucible full' : `next atom in ${Math.max(0, interval - s.spawnClock).toFixed(1)}s`;
  if (now - lastUpgradeRefresh > 250) {
    lastUpgradeRefresh = now;
    refreshUpgradeAffordability();
    renderStage();
    refreshBoosts();
    if (view === 'grimoire' && now - lastGrimoire > 2000) {
      lastGrimoire = now;
      renderGrimoire();
    }
    // keep the fusion banner current while an atom is held over a partner
    if (drag?.moved && drag.over >= 0) setPreview(drag.over);
    else if (!drag && selected >= 0) idleInfo();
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
    if (r.offlineGain) toast(`While you were away (${fmtTime(r.offlineSec)}): +${fmt(r.offlineGain)} light`, 'good');
    last = performance.now();
    renderAll();
  }
});
window.addEventListener('pagehide', () => save(s));

function renderAll() {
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
  toast(`While you were away (${fmtTime(loaded.offlineSec)}): +${fmt(loaded.offlineGain)} light`, 'good');
else if (s.fusions === 0) toast('Hydrogen condenses on its own. Drag one hydrogen onto another.', 'info');
requestAnimationFrame(frame);

