import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  AMAZON_SPECIES, CELL, CFR_POWER, COMPOST, INITIAL, MATURITY, MAX_TIER, NURSERY, PHASES, PHASE_ORDER, S08, SURVIVOR, TESLA,
  TIER_CFR, TIER_CFR_T10_PREMIUM, tierPhase,
  type PhaseId, type SynergyId,
} from '../data/game_constants';
import { DEX_SYNERGY_PER, rollSpecies, tierLabel } from '../data/species';
import {
  INITIAL_UNLOCKED, PROSPECTORS, advancedSwitchCost, catalystCost, computeModifiers, nurseryRate, skipCostCg,
  type DeckModifiers,
} from '../engine/deckModifiers';
import { FORGE, FRAGMENTS, WEAPONS, forgeCost } from '../data/prospector_weapons';
import type { ForestReport, RunResult, SquadSeat } from '../game/survivorEngine';
import {
  MAP, OVERTIME, SANCTUARY, SCALE_PROMOTION_TREES, SECTOR_RULES, SHARED_SANCTUARIES, isBossSector, sectorCol, sectorIdx, sectorRewardMult, sectorRow, type ClassId,
} from '../data/sectors_config';
import { DEFAULT_VEHICLE, MAX_SQUAD, VEHICLES, VEHICLE_MAP, VEHICLE_UPGRADE, seatCount, vehicleUpgradeCost } from '../data/vehicles_mvp';
import { sectorBand, squadPower } from '../engine/powerRating';
import {
  EMPTY_ABSORBED, THREATS, THREAT_IDS, addAbsorb, freshBestiary,
  type Absorbed, type Bestiary, type ThreatId,
} from '../data/threats';
import { clampP1Tier, computeHeteroOdds, computeOdds, isHetero, rollHetero, rollMerge, rollS08DropTier, type HeteroKind, type MergeOutcome } from '../engine/mergeLogic';

const MIN = 60_000;

export type ToastVariant = 'success' | 'error' | 'info' | 'warn';
export interface Toast { id: number; variant: ToastVariant; title: string; lines?: string[] }

export interface TendingState { used: number; recoverUntil: number | null }
export interface SlotItem { tier: number; premium: boolean }

export interface TestLog {
  startedAt: string;
  deckSwaps: number;
  merges: { success: number; great: number; fail: number; defended: number; demoted: number; premium: number; hetero: { up: number; keep: number; down: number } };
  synergyTriggers: Record<SynergyId, number>;
  runs: { sessions: number; victories: number; deaths: number; bossKills: number; kills: number; awakenings: number; transcends: number; seeds: number };
  forges: number;
  explore: { overtimes: number; safeReturns: number; otDeaths: number; sectorsCleared: number; gateBosses: number; chests: number; hooks: number; joins: number; sweeps: number; fragments: number; gatesBroken: number; gateAlarms: number; milestones: number; swaps: number };
  /** v4.3 내 숲 전장 기여 누적 */
  forest: { turretDmg: number; shockDmg: number; padDmg: number; shockCount: number; slowed: number; rainHeal: number; wetPatches: number };
  skips: number;
  compostInputs: number;
  harvests: number;
  t10Planted: number;
  /** v4.4 Cell 식재 · 고목 성소 · 체급 승급 */
  cellPlants: number;
  promotions: number;
}

export interface RunReward {
  drops: Record<1 | 2 | 3, number>; gold: number; cg: number; buffPct: number;
  keep: number; keepOt: number; victory: boolean;
  frags: Record<string, number>; completed: string[]; cleared: number; classUnlocked: ClassId | null;
  absorbed: Absorbed;
  killsBy: Partial<Record<ThreatId, number>>;
  gatesBroken: number;
  gateLeft: { a: number; b: number; hpPct: number } | null;
  /** v4.3 내 숲 기여도 (결과 모달) */
  forest: ForestReport | null;
}

export interface Garage { owned: string[]; selected: string; upgrade: Record<string, number>; license5: boolean; seats: (string | null)[] }
export interface Explore {
  cls: ClassId;
  unlockedCls: ClassId;
  cleared: Record<ClassId, number[]>;
  opened: Record<ClassId, number[]>;
  selected: Record<ClassId, number>;
}
export interface MergeResult extends MergeOutcome {
  catalystUsed: boolean;
  /** v4.4 결과 종 (식물 도감 등록) */
  species?: string;
  newSpecies?: boolean;
  /** v4.4 같은 Phase 이종 Tier 합성 결과 */
  hetero?: { kind: HeteroKind; lo: number; hi: number };
}

/** v4.4 Cell(구획) 식재 — Tier별 개체 수 · 평균 식재 시각(성숙도) · 런 완료 성숙 보너스 */
export interface CellGroup { n: number; t0: number; boost: number; prem?: number; /** T10 고목 종 이름 */ sp?: string[] }
export interface CellPlot { tiers: Record<number, CellGroup> }
export const cellKey = (cls: ClassId, idx: number) => `${cls}-${idx}`;
/** T10 인벤토리 고목 (종 이름 · 돌연변이) */
export interface TreeItem { sp: string; prem: boolean }

interface PersistedState {
  gameTime: number;
  speed: number;
  lastReal: number;
  gold: number;
  cg: number;
  catalyst: number;
  inv: number[];
  prem: number[];
  planted: Record<PhaseId, number>;
  plantedPremiumP4: number;
  amazon: Record<string, number>;
  carbonG: number;
  tending: Record<PhaseId, TendingState>;
  cfrBuff: { pct: number; until: number };
  compost: { fuelMin: number; advanced: boolean };
  nursery: { progress: number; stored: number };
  tesla: { activeUntil: number; readyAt: number };
  deck: (string | null)[];
  unlocked: string[];
  log: TestLog;
  /** 위인 영구 단련 단계 (0~10) */
  forge: Record<string, number>;
  /** v4.1 위인 조각 (10 = 소집 완료) */
  fragments: Record<string, number>;
  onboarded: boolean;
  garage: Garage;
  explore: Explore;
  /** 적 정화 영구 스탯 흡수 */
  absorbed: Absorbed;
  /** v4.2 생태 위협 도감 (정화 수 · 마일스톤 수령 단계) */
  bestiary: Bestiary;
  fxMinimal: boolean;
  bossTestNext: boolean;
  /** v4.4 구획(Cell)별 식재 — key `${체급}-${구획}` */
  cells: Record<string, CellPlot>;
  /** v4.4 식물 도감 — 종 이름 → 획득 수 */
  plantDex: Record<string, number>;
  /** v4.4 인벤토리 T10 고목 종 목록 (inv[10]+prem[10] 과 동기) */
  treeBag: TreeItem[];
}

interface TransientState {
  toasts: Toast[];
  cutin: { id: string; key: number; caption?: string } | null;
}

interface Actions {
  tick: (realDtMs: number) => void;
  catchUpOffline: () => void;
  setSpeed: (n: number) => void;
  setDeckSlot: (slot: number, id: string | null) => void;
  unlock: (id: string) => void;
  unlockAll: () => void;
  resetUnlocks: () => void;
  completeRun: (phase: PhaseId, r: RunResult) => RunReward;
  forgeProspector: (id: string) => void;
  cheatForest: () => void;
  cheatGold: (n: number) => void;
  chooseOnboarding: (pid: string) => void;
  buyVehicle: (id: string) => void;
  selectVehicle: (id: string) => void;
  upgradeVehicle: (id: string) => void;
  setSeat: (i: number, pid: string | null) => void;
  toggleLicense: () => void;
  setExploreClass: (c: ClassId) => void;
  selectSector: (idx: number) => void;
  autoSweep: () => number;
  setFxMinimal: (v: boolean) => void;
  setBossTestNext: (v: boolean) => void;
  cheatFragmentsAll: () => void;
  cheatVehiclesAll: () => void;
  cheatClass: (c: ClassId) => void;
  claimMilestone: (id: ThreatId) => void;
  cheatBestiary: (n: number) => void;
  skipRecovery: (phase: PhaseId) => boolean;
  merge: (a: SlotItem, b: SlotItem, useCatalyst: boolean) => MergeResult | null;
  /** v4.4 인벤토리 → 선택 구획 Cell 식재 (T1~T9) */
  plantToCell: (tier: number, count: number) => boolean;
  /** v4.4 T10 고목 → 정화 완료 구획 성소 식재 (구획당 5그루) */
  plantTree: (idx: number) => boolean;
  checkPromotion: () => ClassId | null;
  cheatTree: (n: number) => void;
  cheatFinalBoss: () => void;
  buyCatalyst: (currency: 'cg' | 'gold') => void;
  compostInput: (tier: number, count: number) => boolean;
  setCompostAdvanced: (on: boolean) => void;
  harvestNursery: () => void;
  activateOvercharge: () => void;
  cheatItems: (tier: number, n: number) => void;
  cheatCatalyst: (n: number) => void;
  cheatCg: (n: number) => void;
  resetCooldowns: () => void;
  resetAll: () => void;
  bumpSynergy: (id: SynergyId) => void;
  pushToast: (variant: ToastVariant, title: string, lines?: string[]) => void;
  dismissToast: (id: number) => void;
  showCutin: (id: string, caption?: string) => void;
  clearCutin: () => void;
}

export type GameState = PersistedState & TransientState & Actions;

function freshLog(): TestLog {
  return {
    startedAt: new Date().toISOString(),
    deckSwaps: 0,
    merges: { success: 0, great: 0, fail: 0, defended: 0, demoted: 0, premium: 0, hetero: { up: 0, keep: 0, down: 0 } },
    synergyTriggers: { resonance: 0, ferment: 0, rainforest: 0, scale: 0 },
    runs: { sessions: 0, victories: 0, deaths: 0, bossKills: 0, kills: 0, awakenings: 0, transcends: 0, seeds: 0 },
    forges: 0,
    explore: { overtimes: 0, safeReturns: 0, otDeaths: 0, sectorsCleared: 0, gateBosses: 0, chests: 0, hooks: 0, joins: 0, sweeps: 0, fragments: 0, gatesBroken: 0, gateAlarms: 0, milestones: 0, swaps: 0 },
    forest: { turretDmg: 0, shockDmg: 0, padDmg: 0, shockCount: 0, slowed: 0, rainHeal: 0, wetPatches: 0 },
    skips: 0, compostInputs: 0, harvests: 0, t10Planted: 0, cellPlants: 0, promotions: 0,
  };
}

function freshState(): PersistedState {
  return {
    gameTime: 0,
    speed: 1,
    lastReal: Date.now(),
    gold: INITIAL.gold,
    cg: INITIAL.cg,
    catalyst: INITIAL.catalyst,
    inv: [...INITIAL.inv],
    prem: new Array(MAX_TIER + 1).fill(0),
    planted: plantedFromCells(initialCells()),
    plantedPremiumP4: 0,
    amazon: Object.fromEntries(AMAZON_SPECIES.map((s) => [s.id, 0])),
    carbonG: 0,
    tending: { P1: { used: 0, recoverUntil: null }, P2: { used: 0, recoverUntil: null }, P3: { used: 0, recoverUntil: null }, P4: { used: 0, recoverUntil: null } },
    cfrBuff: { pct: 0, until: 0 },
    compost: { fuelMin: 0, advanced: false },
    nursery: { progress: 0, stored: 0 },
    tesla: { activeUntil: 0, readyAt: 0 },
    deck: ['sejong', 'mendel', 'pasteur'],
    unlocked: [...INITIAL_UNLOCKED],
    log: freshLog(),
    forge: {},
    fragments: {},
    onboarded: false,
    garage: freshGarage(),
    explore: freshExplore(),
    absorbed: { ...EMPTY_ABSORBED },
    bestiary: freshBestiary(),
    fxMinimal: false,
    bossTestNext: false,
    cells: initialCells(),
    plantDex: {},
    treeBag: [],
  };
}

function initialCells(): Record<string, CellPlot> {
  const tiers: Record<number, CellGroup> = {};
  for (const [t, n] of Object.entries(CELL.initialCell)) tiers[Number(t)] = { n, t0: 0, boost: 0 };
  return { [cellKey(1, 1)]: { tiers } };
}

// ── v4.4 Cell 식재 · CFR · 전장 공격력 치환 ──
/** 성숙도: 식재 50% → 시간 경과·런 완료로 최대 100% (상한 고정) */
export function maturityOf(g: CellGroup, now: number) {
  const grown = Math.max(0, now - g.t0) / (MATURITY.fullHours * 60 * MIN) * (MATURITY.max - MATURITY.start);
  return Math.min(MATURITY.max, MATURITY.start + grown + g.boost);
}
/** Cell 1곳의 CFR (g/hr) — Tier 기준표 × 성숙도 × 위인 CFR 보정 */
export function cellCfr(plot: CellPlot | undefined, now: number, mods?: DeckModifiers) {
  if (!plot) return 0;
  let sum = 0;
  for (const [ts, g] of Object.entries(plot.tiers)) {
    const t = Number(ts);
    if (g.n <= 0) continue;
    const m = maturityOf(g, now);
    const base = t >= MAX_TIER ? (g.n - (g.prem ?? 0)) * TIER_CFR[t] + (g.prem ?? 0) * TIER_CFR_T10_PREMIUM : g.n * TIER_CFR[t];
    sum += base * m * (mods ? (t >= MAX_TIER ? mods.p4CfrMult : mods.p13CfrMult) : 1);
  }
  return sum;
}
export function cellAvgMaturity(plot: CellPlot | undefined, now: number) {
  if (!plot) return 0;
  let n = 0, m = 0;
  for (const g of Object.values(plot.tiers)) { n += g.n; m += g.n * maturityOf(g, now); }
  return n ? m / n : 0;
}
export function plantedFromCells(cells: Record<string, CellPlot>): Record<PhaseId, number> {
  const out: Record<PhaseId, number> = { P1: 0, P2: 0, P3: 0, P4: 0 };
  for (const c of Object.values(cells)) for (const [t, g] of Object.entries(c.tiers)) out[tierPhase(Number(t))] += g.n;
  return out;
}
export function premTreesFromCells(cells: Record<string, CellPlot>) {
  return Object.values(cells).reduce((a, c) => a + (c.tiers[MAX_TIER]?.prem ?? 0), 0);
}
/** 체급 맵에 심은 고목 수 (공용 성소 제외 · 내 식재) */
export function treesInClass(cells: Record<string, CellPlot>, cls: ClassId) {
  let n = 0;
  for (const [k, c] of Object.entries(cells)) if (k.startsWith(`${cls}-`)) n += c.tiers[MAX_TIER]?.n ?? 0;
  return n;
}
function addToCell(plot: CellPlot | undefined, tier: number, k: number, now: number, prem = 0, sp?: string): CellPlot {
  const tiers = { ...(plot?.tiers ?? {}) };
  const g = tiers[tier];
  const spl = sp ? [sp] : [];
  if (!g || g.n <= 0) tiers[tier] = { n: k, t0: now, boost: 0, prem, sp: spl };
  else {
    const n = g.n + k;
    tiers[tier] = { n, t0: (g.t0 * g.n + now * k) / n, boost: (g.boost * g.n) / n, prem: (g.prem ?? 0) + prem, sp: [...(g.sp ?? []), ...spl] };
  }
  return { tiers };
}
/** v4.4 출격 체급 맵의 고목 성소 목록 (내 식재 + 공용 NPC) */
export function sanctuariesFor(cells: Record<string, CellPlot>, cls: ClassId) {
  const out: { idx: number; trees: number; owner: string | null; species: string[] }[] = [];
  for (const [k, c] of Object.entries(cells)) {
    const [kc, ki] = k.split('-').map(Number);
    const g = c.tiers[MAX_TIER];
    if (kc === cls && g && g.n > 0) out.push({ idx: ki, trees: g.n, owner: null, species: g.sp ?? [] });
  }
  for (const sh of SHARED_SANCTUARIES[cls]) if (!out.some((o) => o.idx === sh.idx)) out.push({ idx: sh.idx, trees: sh.trees, owner: sh.owner, species: [] });
  return out;
}

function freshGarage(): Garage {
  return { owned: [DEFAULT_VEHICLE], selected: DEFAULT_VEHICLE, upgrade: {}, license5: false, seats: new Array(MAX_SQUAD).fill(null) };
}
function freshExplore(): Explore {
  return { cls: 1, unlockedCls: 1, cleared: { 1: [], 2: [], 3: [] }, opened: { 1: [], 2: [], 3: [] }, selected: { 1: 1, 2: 1, 3: 1 } };
}

// ── v4.1 탐험 · 스쿼드 파생 계산 ──
export const isComplete = (frags: Record<string, number>, pid: string) => (frags[pid] ?? 0) >= FRAGMENTS.complete;

export function rowOpen(cleared: number[], r: number) {
  return r === 0 || cleared.includes(r * MAP.cols);
}
/** 출격 가능 구획: 열린 행 + (정화됨 | 정화 구획과 인접 | 구획 1) */
export function sectorReachable(cleared: number[], idx: number) {
  const c = sectorCol(idx), r = sectorRow(idx);
  if (!rowOpen(cleared, r)) return false;
  if (idx === 1 || cleared.includes(idx)) return true;
  const n = [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]];
  return n.some(([x, y]) => x >= 0 && y >= 0 && x < MAP.cols && y < MAP.rows && cleared.includes(sectorIdx(x, y)));
}

type SquadInput = Pick<PersistedState, 'garage' | 'fragments' | 'forge'>;
export function squadSeats(s: SquadInput): SquadSeat[] {
  const n = seatCount(s.garage.selected, s.garage.license5);
  const out: SquadSeat[] = [];
  for (const pid of s.garage.seats.slice(0, n)) {
    if (pid && WEAPONS[pid] && isComplete(s.fragments, pid)) out.push({ pid, frags: s.fragments[pid] ?? 0, forge: s.forge[pid] ?? 0 });
  }
  return out;
}
export function currentPower(s: SquadInput & Pick<PersistedState, 'absorbed'>) {
  return squadPower(squadSeats(s), s.garage.selected, s.garage.upgrade[s.garage.selected] ?? 0, s.absorbed);
}
/** 자동 소탕 대상: 열린 행 · 미정화 · 일반 구획 · 정화 최전선보다 하위 · 초록(압도) */
export function sweepTargets(s: SquadInput & Pick<PersistedState, 'absorbed' | 'explore'> & Partial<PowerInput>, cls: ClassId) {
  const cleared = s.explore.cleared[cls];
  const frontier = cleared.length ? Math.max(...cleared) : 0;
  const out: number[] = [];
  for (let idx = 1; idx < frontier; idx++) {
    if (cleared.includes(idx) || isBossSector(idx) || !rowOpen(cleared, sectorRow(idx))) continue;
    if (sectorBand(sectorPower(s, cls, idx), cls, idx, 'P1', false) === 'green') out.push(idx);
  }
  return out;
}

// ── 파생 계산 (selectors) ──
type CfrInput = Pick<PersistedState, 'cells' | 'amazon' | 'cfrBuff' | 'gameTime'> & { plantDex?: Record<string, number> };
/** v4.4 계정 전체 CFR — Cell(구획)에 식재된 개체만 합산 (인벤토리 보관분은 0) */
export function computeCfr(s: CfrInput, mods: DeckModifiers) {
  const byPhase: Record<PhaseId, number> = { P1: 0, P2: 0, P3: 0, P4: 0 };
  const count: Record<PhaseId, number> = { P1: 0, P2: 0, P3: 0, P4: 0 };
  for (const plot of Object.values(s.cells ?? {})) {
    for (const [ts, g] of Object.entries(plot.tiers)) {
      const t = Number(ts), p = tierPhase(t);
      if (g.n <= 0) continue;
      count[p] += g.n;
      byPhase[p] += cellCfr({ tiers: { [t]: g } }, s.gameTime, mods);
    }
  }
  const phasesPresent = PHASE_ORDER.filter((p) => count[p] > 0).length;
  const speciesPresent = Object.values(s.amazon).filter((n) => n > 0).length;
  const dexN = Object.values(s.plantDex ?? {}).filter((n) => n > 0).length;
  const synergyRaw = Math.max(0, phasesPresent - 1) * CELL.synergyPerPhasePct + speciesPresent * CELL.synergyPerSpeciesPct + Math.floor(dexN / DEX_SYNERGY_PER);
  const synergyPct = Math.min(synergyRaw, mods.cellSynergyCapPct);
  const buffPct = s.cfrBuff.until > s.gameTime ? s.cfrBuff.pct : 0;
  const base = PHASE_ORDER.reduce((a, p) => a + byPhase[p], 0);
  const total = base * (1 + synergyPct / 100) * (1 + buffPct / 100);
  return { total, base, byPhase, synergyPct, synergyRaw, buffPct, dexN };
}

export type PowerInput = CfrInput & Pick<PersistedState, 'deck'>;
/** v4.4 전장 공격력 치환: globalMult = 1 + 0.15√(계정 CFR) · localMult = 1 + min(1, 구획 CFR / 체급 기준) (상한 ×2.0) */
export function cfrPowerMult(s: PowerInput, cls: ClassId, idx: number, mods: DeckModifiers = computeModifiers(s.deck)) {
  const total = computeCfr(s, mods).total;
  const sector = cellCfr(s.cells?.[cellKey(cls, idx)], s.gameTime, mods);
  const ref = CFR_POWER.sectorRef[cls] ?? 80;
  const global = 1 + CFR_POWER.globalK * Math.sqrt(Math.max(0, total));
  const local = Math.min(CFR_POWER.localCap, 1 + Math.min(1, sector / ref));
  return { total, sector, ref, global, local, final: global * local };
}
/** 구획 출격 전투력 (스쿼드 DPS × 탄소 정화력 배수) */
export function sectorPower(s: SquadInput & Pick<PersistedState, 'absorbed'> & Partial<PowerInput>, cls: ClassId, idx: number) {
  const base = currentPower(s);
  if (!s.cells || !s.deck) return base;
  const st = useGameStore.getState();
  return base * cfrPowerMult({ cells: s.cells, amazon: s.amazon ?? st.amazon, cfrBuff: s.cfrBuff ?? st.cfrBuff, gameTime: s.gameTime ?? st.gameTime, plantDex: s.plantDex ?? st.plantDex, deck: s.deck }, cls, idx).final;
}
export const fmtMult = (n: number) => `×${n.toFixed(2)}`;

export function maxCharges(p: PhaseId, mods: DeckModifiers) {
  return PHASES[p].charges + mods.tendingChargesBonus;
}
export function recoveryMs(p: PhaseId, mods: DeckModifiers) {
  return PHASES[p].recoveryMin * mods.tendingCooldownMult * MIN;
}

/** 게임 시간 진행 (순수 함수) */
function advance(s: GameState, dtMs: number): Partial<PersistedState> {
  const mods = computeModifiers(s.deck);
  let t = s.gameTime;
  let remaining = dtMs;
  let carbon = s.carbonG;
  let fuel = s.compost.fuelMin;
  let prog = s.nursery.progress;
  let stored = s.nursery.stored;
  while (remaining > 0) {
    const step = Math.min(remaining, MIN);
    const stepMin = step / MIN;
    carbon += (computeCfr({ ...s, gameTime: t }, mods).total * step) / 3_600_000;
    const compostOn = fuel > 0;
    const rate = nurseryRate(mods, compostOn, s.compost.advanced, t < s.tesla.activeUntil).perMin;
    if (stored < NURSERY.cap) {
      prog += rate * stepMin;
      while (prog >= 1 && stored < NURSERY.cap) { prog -= 1; stored += 1; }
      if (stored >= NURSERY.cap) prog = 0;
    }
    if (compostOn) fuel = Math.max(0, fuel - stepMin * (s.compost.advanced ? COMPOST.advancedBurnRate : 1));
    t += step;
    remaining -= step;
  }

  let tending = s.tending;
  for (const p of PHASE_ORDER) {
    const st = tending[p];
    const max = maxCharges(p, mods);
    if (st.recoverUntil !== null && st.recoverUntil <= t) {
      tending = { ...tending, [p]: { used: 0, recoverUntil: null } };
    } else if (st.recoverUntil === null && st.used >= max) {
      tending = { ...tending, [p]: { ...st, recoverUntil: t + recoveryMs(p, mods) } };
    }
  }
  const compostChanged = fuel !== s.compost.fuelMin;
  return {
    gameTime: t,
    carbonG: carbon,
    compost: compostChanged ? { ...s.compost, fuelMin: fuel } : s.compost,
    nursery: prog !== s.nursery.progress || stored !== s.nursery.stored ? { progress: prog, stored } : s.nursery,
    tending,
    lastReal: Date.now(),
  };
}

let toastSeq = 1;
let cutinSeq = 1;

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => {
      /** Cg/Gold 지출 + 케인스 승수 환급. 성공 시 환급액 반환, 부족 시 null */
      const spend = (currency: 'cg' | 'gold', cost: number): { refund: number } | null => {
        const s = get();
        if (s[currency] < cost) return null;
        const mods = computeModifiers(s.deck);
        const refund = Math.floor(cost * mods.refundRate);
        set({ [currency]: s[currency] - cost + refund } as Partial<GameState>);
        if (mods.activeSynergies.includes('scale')) get().bumpSynergy('scale');
        return { refund };
      };
      const receipt = (currency: 'cg' | 'gold', cost: number, refund: number) => {
        const label = currency === 'cg' ? 'Cg' : 'Gold';
        const lines = [`-${cost.toLocaleString()} ${label}`];
        if (refund > 0) lines.push(`케인스 승수 환급 +${refund.toLocaleString()} ${label}`);
        return lines;
      };

      return {
        ...freshState(),
        toasts: [],
        cutin: null,

        tick: (realDtMs) => {
          const s = get();
          set(advance(s, realDtMs * s.speed));
        },
        catchUpOffline: () => {
          const s = get();
          const away = Math.min(Date.now() - s.lastReal, 24 * 60 * MIN);
          if (away > 5000) {
            set(advance(s, away));
            if (away > MIN) get().pushToast('info', '오프라인 진행 반영', [`${Math.round(away / MIN)}분 경과분 정산 완료`]);
          } else set({ lastReal: Date.now() });
        },
        setSpeed: (n) => set({ speed: n }),

        setDeckSlot: (slot, id) => {
          const s = get();
          const deck = [...s.deck];
          if (id) {
            const other = deck.indexOf(id);
            if (other === slot) return;
            if (other >= 0) deck[other] = deck[slot];
          }
          deck[slot] = id;
          set({ deck, log: { ...s.log, deckSwaps: s.log.deckSwaps + 1 } });
        },
        unlock: (id) => {
          const s = get();
          if (!s.unlocked.includes(id)) set({ unlocked: [...s.unlocked, id] });
        },
        unlockAll: () => set({ unlocked: PROSPECTORS.map((p) => p.id) }),
        resetUnlocks: () => {
          const deck = get().deck.map((id) => (id && INITIAL_UNLOCKED.includes(id) ? id : null));
          set({ unlocked: [...INITIAL_UNLOCKED], deck });
        },

        completeRun: (phase, r) => {
          const s = get();
          const mods = computeModifiers(s.deck);
          const cfg = SURVIVOR.phase[phase];
          // 기본 60초 내 사망: 50% / 오버타임 중 사망: 기본 100% + 오버타임 추가분 50%
          const keep = r.died && r.overtime === 0 ? OVERTIME.deathKeepBase : 1;
          const keepOt = r.died ? OVERTIME.deathKeepOvertime : 1;
          const seedCount = Math.floor(r.base.seeds * keep + r.ot.seeds * keepOt) + (r.safeReturn ? cfg.clearSeeds : 0);
          const drops: Record<1 | 2 | 3, number> = { 1: 0, 2: 0, 3: 0 };
          const inv = [...s.inv];
          const plantDex = { ...s.plantDex };
          for (let i = 0; i < seedCount; i++) {
            const tier = clampP1Tier(rollS08DropTier(mods)); // FROZEN: P1-T1~T3 only
            drops[tier] += 1;
            inv[tier] += 1;
            const sp = rollSpecies(tier);
            if (sp) plantDex[sp.name] = (plantDex[sp.name] ?? 0) + 1;
          }
          // v4.4 지속 성장: 런 완료 → 출격 구획 Cell 성숙도 +5% · 그 외 +2% (상한 100%)
          const homeKey = cellKey(s.explore.cls, r.endSector ?? s.explore.selected[s.explore.cls]);
          const cells: Record<string, CellPlot> = {};
          for (const [k, c] of Object.entries(s.cells)) {
            const add = k === homeKey ? MATURITY.runBonusHome : MATURITY.runBonusOther;
            const tiers: Record<number, CellGroup> = {};
            for (const [t, g] of Object.entries(c.tiers)) tiers[Number(t)] = { ...g, boost: Math.min(MATURITY.max - MATURITY.start, g.boost + add) };
            cells[k] = { tiers };
          }
          const gold = Math.round((r.base.gold * keep + r.ot.gold * keepOt) * cfg.rewardMult + (r.safeReturn ? cfg.clearGold : 0));
          const cg = Math.round((r.base.cg * keep + r.ot.cg * keepOt) * cfg.rewardMult);
          const survived = Math.min(1, r.time / OVERTIME.base);
          const buffPct = Math.round(S08.buffMinPct + (S08.buffMaxPct - S08.buffMinPct) * survived * (r.safeReturn ? 1 : 0.5));
          const buffActive = s.cfrBuff.until > s.gameTime ? s.cfrBuff.pct : 0;
          const cfrBuff = buffPct >= buffActive
            ? { pct: buffPct, until: s.gameTime + S08.buffDurationMin * MIN }
            : s.cfrBuff;

          // 위인 조각
          const frags: Record<string, number> = {};
          const fragments = { ...s.fragments };
          const completed: string[] = [];
          for (const pid of new Set([...Object.keys(r.base.frags), ...Object.keys(r.ot.frags)])) {
            const n = Math.round((r.base.frags[pid] ?? 0) * keep + (r.ot.frags[pid] ?? 0) * keepOt);
            if (n <= 0) continue;
            frags[pid] = n;
            const before = fragments[pid] ?? 0;
            fragments[pid] = before + n;
            if (before < FRAGMENTS.complete && fragments[pid] >= FRAGMENTS.complete) completed.push(pid);
          }
          const unlocked = [...s.unlocked];
          for (const pid of completed) if (!unlocked.includes(pid)) unlocked.push(pid);

          // 탐험 진행 (구획 정화 · 상자 · 체급 해금)은 생존 여부와 무관하게 기록
          const cls = s.explore.cls;
          const cleared = Array.from(new Set([...s.explore.cleared[cls], ...r.cleared])).sort((a, b) => a - b);
          const opened = Array.from(new Set([...s.explore.opened[cls], ...r.chestsOpened]));
          // v4.4 체급 승급은 checkPromotion (최종 보스 격파 AND 고목 식재 수) 에서 처리
          const explore: Explore = {
            ...s.explore,
            cleared: { ...s.explore.cleared, [cls]: cleared },
            opened: { ...s.explore.opened, [cls]: opened },
          };
          const absorbed = addAbsorb(s.absorbed, r.absorbed);
          const bestiary = { ...s.bestiary };
          for (const id of Object.keys(r.killsBy ?? {}) as ThreatId[]) {
            if (!bestiary[id]) continue;
            bestiary[id] = { ...bestiary[id], kills: bestiary[id].kills + (r.killsBy[id] ?? 0) };
          }

          const st = s.tending[phase];
          const used = st.used + 1;
          const max = maxCharges(phase, mods);
          const tending = {
            ...s.tending,
            [phase]: { used, recoverUntil: used >= max ? s.gameTime + recoveryMs(phase, mods) : st.recoverUntil },
          };
          const synergyTriggers = { ...s.log.synergyTriggers };
          if (mods.activeSynergies.includes('rainforest') && s.planted.P1 + s.planted.P2 + s.planted.P3 + s.planted.P4 > 0) synergyTriggers.rainforest += 1;
          const R = s.log.runs;
          const E = s.log.explore;
          const fragTotal = Object.values(frags).reduce((a, b) => a + b, 0);
          set({
            inv, plantDex, cells, gold: s.gold + gold, cg: s.cg + cg, cfrBuff, tending, fragments, unlocked, explore, absorbed, bestiary,
            log: {
              ...s.log,
              synergyTriggers,
              runs: {
                sessions: R.sessions + 1,
                victories: R.victories + (r.safeReturn ? 1 : 0),
                deaths: R.deaths + (r.died ? 1 : 0),
                bossKills: R.bossKills + r.gateBossKills.length,
                kills: R.kills + r.kills,
                awakenings: R.awakenings + r.awakenings,
                transcends: R.transcends + r.transcends,
                seeds: R.seeds + seedCount,
              },
              explore: {
                overtimes: E.overtimes + r.overtime,
                safeReturns: E.safeReturns + (r.safeReturn ? 1 : 0),
                otDeaths: E.otDeaths + (r.died && r.overtime > 0 ? 1 : 0),
                sectorsCleared: E.sectorsCleared + r.cleared.length,
                gateBosses: E.gateBosses + r.gateBossKills.filter((i) => isBossSector(i)).length,
                chests: E.chests + r.chestsOpened.length,
                hooks: E.hooks + r.hooks,
                joins: E.joins + r.joins.length,
                sweeps: E.sweeps,
                fragments: E.fragments + fragTotal,
                gatesBroken: E.gatesBroken + (r.gatesBroken ?? 0),
                gateAlarms: E.gateAlarms + (r.alarms ?? 0),
                milestones: E.milestones,
                swaps: E.swaps + (r.swaps ?? 0),
              },
              forest: r.forest ? {
                turretDmg: s.log.forest.turretDmg + r.forest.turretDmg,
                shockDmg: s.log.forest.shockDmg + r.forest.shockDmg,
                padDmg: s.log.forest.padDmg + r.forest.padDmg,
                shockCount: s.log.forest.shockCount + r.forest.shockCount,
                slowed: s.log.forest.slowed + r.forest.slowed,
                rainHeal: s.log.forest.rainHeal + r.forest.rainHeal,
                wetPatches: s.log.forest.wetPatches + r.forest.wetPatches,
              } : s.log.forest,
            },
          });
          for (const pid of completed) get().pushToast('success', '위인 소집 완료!', [`${PROSPECTORS.find((p) => p.id === pid)?.name_ko ?? pid} 10조각 — 차고에서 탑승 가능`]);
          const classUnlocked = get().checkPromotion();
          if (!classUnlocked && r.classUnlock && cls < 3 && s.explore.unlockedCls <= cls) {
            const need = SCALE_PROMOTION_TREES[cls];
            get().pushToast('warn', `체급 ${cls} 최종 관문 보스 격파 ✓`, [`승급 조건: 고목 식재 ${treesInClass(get().cells, cls)}/${need}그루`, '월드 › 탐험 맵에서 정화 구획에 T10 고목을 심으세요']);
          }
          return {
            drops, gold, cg, buffPct, keep, keepOt, victory: r.safeReturn, frags, completed, cleared: r.cleared.length, classUnlocked,
            absorbed: r.absorbed, killsBy: r.killsBy ?? {}, gatesBroken: r.gatesBroken ?? 0, gateLeft: r.gateLeft ?? null, forest: r.forest ?? null,
          };
        },

        forgeProspector: (id) => {
          const s = get();
          const stage = s.forge[id] ?? 0;
          if (stage >= FORGE.maxStage) return;
          const have = s.fragments[id] ?? 0;
          const mods = computeModifiers(s.deck);
          const base = forgeCost(stage);
          const goldCost = Math.ceil(base.gold * (1 - mods.goldDiscount));
          if (have < FRAGMENTS.complete) {
            get().pushToast('error', '소집 미완성', [`${have}/${FRAGMENTS.complete}조각 — 10조각 완성 후 단련 가능`]);
            return;
          }
          if (have - FRAGMENTS.complete < base.frags || s.gold < goldCost) {
            get().pushToast('error', '단련 재료 부족', [`초과 조각 ${have - FRAGMENTS.complete}/${base.frags} · ${goldCost.toLocaleString()} Gold 필요`]);
            return;
          }
          const r1 = spend('gold', goldCost)!;
          const after = get();
          set({
            forge: { ...after.forge, [id]: stage + 1 },
            fragments: { ...after.fragments, [id]: have - base.frags },
            log: { ...after.log, forges: after.log.forges + 1 },
          });
          const lines = [`초과 조각 -${base.frags} · -${goldCost.toLocaleString()} Gold`];
          if (r1.refund > 0) lines.push(`케인스 승수 환급 +${r1.refund} Gold`);
          get().pushToast('success', `단련 ${stage + 1}단 승급`, lines);
        },

        chooseOnboarding: (pid) => {
          const s = get();
          if (s.onboarded || !WEAPONS[pid]) return;
          set({ onboarded: true, fragments: { ...s.fragments, [pid]: (s.fragments[pid] ?? 0) + 1 }, garage: freshGarage() });
          get().pushToast('success', '첫 위인 조각 획득', [`${PROSPECTORS.find((p) => p.id === pid)?.name_ko} 1/10조각`, '기본 1인승 전동 킥보드 지급', '런 중 합류 스팟·조각 상자에서 함께 싸웁니다']);
        },
        buyVehicle: (id) => {
          const s = get();
          const v = VEHICLE_MAP[id];
          if (!v || s.garage.owned.includes(id)) return;
          const cost = Math.ceil(v.price * (1 - computeModifiers(s.deck).goldDiscount));
          const paid = spend('gold', cost);
          if (!paid) { get().pushToast('error', 'Gold 부족', [`${v.name} ${cost.toLocaleString()} Gold`]); return; }
          const g = get().garage;
          set({ garage: { ...g, owned: [...g.owned, id], selected: id } });
          get().pushToast('success', `${v.icon} ${v.name} 구매 · ${v.seats}인승`, receipt('gold', cost, paid.refund));
        },
        selectVehicle: (id) => {
          const g = get().garage;
          if (!g.owned.includes(id)) return;
          set({ garage: { ...g, selected: id } });
        },
        upgradeVehicle: (id) => {
          const s = get();
          const stage = s.garage.upgrade[id] ?? 0;
          if (!s.garage.owned.includes(id) || stage >= VEHICLE_UPGRADE.maxStage) return;
          const cost = Math.ceil(vehicleUpgradeCost(stage) * (1 - computeModifiers(s.deck).goldDiscount));
          const paid = spend('gold', cost);
          if (!paid) { get().pushToast('error', 'Gold 부족', [`필요 ${cost.toLocaleString()} Gold`]); return; }
          const g = get().garage;
          set({ garage: { ...g, upgrade: { ...g.upgrade, [id]: stage + 1 } } });
          get().pushToast('success', `${VEHICLE_MAP[id].attackName} ${stage + 1}단`, receipt('gold', cost, paid.refund));
        },
        setSeat: (i, pid) => {
          const s = get();
          if (pid && !isComplete(s.fragments, pid)) { get().pushToast('error', '탑승 불가', ['10조각 소집 완료 위인만 차고 탑승 가능']); return; }
          const seats = [...s.garage.seats];
          if (pid) { const other = seats.indexOf(pid); if (other >= 0) seats[other] = seats[i]; }
          seats[i] = pid;
          set({ garage: { ...s.garage, seats } });
        },
        toggleLicense: () => {
          const g = get().garage;
          set({ garage: { ...g, license5: !g.license5 } });
          get().pushToast(g.license5 ? 'info' : 'success', g.license5 ? '5번째 보조석 잠금 (테스트)' : 'Private License · 5번째 보조석 해금', g.license5 ? undefined : ['MVP 테스트 해금 — 실결제 없음']);
        },
        setExploreClass: (c) => {
          const s = get();
          if (c > s.explore.unlockedCls) return;
          set({ explore: { ...s.explore, cls: c } });
        },
        selectSector: (idx) => {
          const s = get();
          const cls = s.explore.cls;
          if (!sectorReachable(s.explore.cleared[cls], idx)) return;
          set({ explore: { ...s.explore, selected: { ...s.explore.selected, [cls]: idx } } });
        },
        autoSweep: () => {
          const s = get();
          const cls = s.explore.cls;
          const targets = sweepTargets(s, cls);
          if (targets.length === 0) { get().pushToast('info', '자동 소탕 대상 없음', ['초록(압도) 미정화 하위 구획이 없습니다']); return 0; }
          const mods = computeModifiers(s.deck);
          const inv = [...s.inv];
          let gold = 0, seeds = 0;
          for (const idx of targets) {
            gold += SECTOR_RULES.purgeGold * 2 * sectorRewardMult(cls, idx) * SECTOR_RULES.sweepRewardRate;
            seeds += Math.max(1, Math.round(SECTOR_RULES.purgeSeeds * SECTOR_RULES.sweepRewardRate));
          }
          for (let i = 0; i < seeds; i++) inv[clampP1Tier(rollS08DropTier(mods))] += 1; // FROZEN: P1 only
          gold = Math.round(gold);
          const cleared = Array.from(new Set([...s.explore.cleared[cls], ...targets])).sort((a, b) => a - b);
          set({
            inv, gold: s.gold + gold,
            explore: { ...s.explore, cleared: { ...s.explore.cleared, [cls]: cleared } },
            log: { ...s.log, explore: { ...s.log.explore, sweeps: s.log.explore.sweeps + 1, sectorsCleared: s.log.explore.sectorsCleared + targets.length } },
          });
          get().pushToast('success', `청사진/드론 자동 소탕 · ${targets.length}구획`, [`P1 씨앗 ${seeds} · Gold +${gold.toLocaleString()}`]);
          return targets.length;
        },
        setFxMinimal: (v) => set({ fxMinimal: v }),
        setBossTestNext: (v) => set({ bossTestNext: v }),
        cheatFragmentsAll: () => {
          const s = get();
          const fragments = { ...s.fragments };
          for (const p of PROSPECTORS) fragments[p.id] = (fragments[p.id] ?? 0) + 10;
          const unlocked = Array.from(new Set([...s.unlocked, ...PROSPECTORS.filter((p) => fragments[p.id] >= FRAGMENTS.complete).map((p) => p.id)]));
          set({ fragments, unlocked, onboarded: true });
          get().pushToast('success', '전 위인 +10조각', ['14인 전원 소집 완료']);
        },
        cheatVehiclesAll: () => {
          const g = get().garage;
          set({ garage: { ...g, owned: VEHICLES.map((v) => v.id) } });
          get().pushToast('success', '전 탈것 해금', VEHICLES.map((v) => `${v.icon} ${v.name}`));
        },
        claimMilestone: (id) => {
          const s = get();
          const e = s.bestiary[id];
          const def = THREATS[id];
          if (!e || e.claimed >= def.milestones.length || e.kills < def.milestones[e.claimed]) return;
          const bonus = def.bonus[e.claimed];
          set({
            absorbed: addAbsorb(s.absorbed, bonus),
            bestiary: { ...s.bestiary, [id]: { ...e, claimed: e.claimed + 1 } },
            log: { ...s.log, explore: { ...s.log.explore, milestones: s.log.explore.milestones + 1 } },
          });
          const lines = Object.entries(bonus).map(([k, v]) => `${{ speedPct: '이동 속도', hp: '최대 내구도', atkPct: '정화력', magnetPct: '자석 반경' }[k]} +${v}${k === 'hp' ? '' : '%'}`);
          get().pushToast('success', `📖 ${def.name} ${def.milestones[e.claimed]}${def.boss ? '회' : '마리'} 정화 보너스`, lines);
        },
        cheatBestiary: (n) => {
          const s = get();
          const bestiary = { ...s.bestiary };
          for (const id of THREAT_IDS) bestiary[id] = { ...bestiary[id], kills: bestiary[id].kills + (THREATS[id].boss ? Math.max(1, Math.round(n / 50)) : n) };
          set({ bestiary });
          get().pushToast('success', `도감 전 위협 +${n} 정화 (보스 +${Math.max(1, Math.round(n / 50))})`);
        },
        cheatClass: (c) => {
          const s = get();
          set({ explore: { ...s.explore, cls: c, unlockedCls: Math.max(s.explore.unlockedCls, c) as ClassId } });
          get().pushToast('info', `체급 ${c} 전환`);
        },

        cheatForest: () => {
          const s = get();
          const amazon = { ...s.amazon };
          for (let i = 0; i < 2; i++) {
            const sp = AMAZON_SPECIES[(i * 2 + Math.floor(Math.random() * 5)) % AMAZON_SPECIES.length];
            amazon[sp.id] = (amazon[sp.id] ?? 0) + 1;
          }
          const cls = s.explore.cls;
          const idx = sectorReachable(s.explore.cleared[cls], s.explore.selected[cls]) ? s.explore.selected[cls] : 1;
          const key = cellKey(cls, idx);
          let plot = s.cells[key];
          plot = addToCell(plot, 3, 10, s.gameTime);
          plot = addToCell(plot, 6, 4, s.gameTime);
          plot = addToCell(plot, 9, 4, s.gameTime);
          plot = addToCell(plot, MAX_TIER, 2, s.gameTime);
          const cells = { ...s.cells, [key]: plot };
          set({ cells, planted: plantedFromCells(cells), amazon });
          get().pushToast('success', `풀세팅 숲 식재 · Cell ${cls}-${idx}`, [`${tierLabel(3)} +10 · ${tierLabel(6)} +4 · ${tierLabel(9)} +4 · P4 고목 · T10 +2`]);
        },
        cheatGold: (n) => set({ gold: get().gold + n }),

        skipRecovery: (phase) => {
          const s = get();
          const st = s.tending[phase];
          if (st.recoverUntil === null) return false;
          const mods = computeModifiers(s.deck);
          const remainingMin = Math.max(0, (st.recoverUntil - s.gameTime) / MIN);
          const cost = skipCostCg(Math.ceil(remainingMin), PHASES[phase].skipRatePerMin, mods);
          const paid = spend('cg', cost);
          if (!paid) {
            get().pushToast('error', 'Cg 부족', [`필요 ${cost.toLocaleString()} Cg`]);
            return false;
          }
          const after = get();
          set({
            tending: { ...after.tending, [phase]: { used: 0, recoverUntil: null } },
            log: { ...after.log, skips: after.log.skips + 1 },
          });
          get().pushToast('success', `${phase} 회복 즉시 완료`, receipt('cg', cost, paid.refund));
          return true;
        },

        merge: (a, b, useCatalyst) => {
          const s = get();
          if (a.tier >= MAX_TIER || b.tier >= MAX_TIER) return null;
          const same = a.tier === b.tier;
          if (!same && !isHetero(a.tier, b.tier)) return null;
          // 재료 차감 (같은 Tier 는 2개, 이종은 각 1개)
          const inv = [...s.inv];
          const prem = [...s.prem];
          for (const it of [a, b]) {
            if (it.premium) { if (prem[it.tier] <= 0) { get().pushToast('error', '재료 부족'); return null; } prem[it.tier] -= 1; }
            else { if (inv[it.tier] <= 0) { get().pushToast('error', '재료 부족'); return null; } inv[it.tier] -= 1; }
          }
          if (useCatalyst && s.catalyst < 1) {
            get().pushToast('error', 'Catalyst 부족');
            return null;
          }
          const mods = computeModifiers(s.deck);
          const log = { ...s.log, merges: { ...s.log.merges, hetero: { ...s.log.merges.hetero } }, synergyTriggers: { ...s.log.synergyTriggers } };
          let out: MergeOutcome;
          let hetero: MergeResult['hetero'];
          let catalystUsed = useCatalyst;
          if (same) {
            const t = a.tier;
            const needPrem = (a.premium ? 1 : 0) + (b.premium ? 1 : 0);
            const odds = computeOdds(t, mods, useCatalyst, needPrem);
            if (!odds) return null;
            out = rollMerge(odds, mods);
            log.merges[out.kind] += 1;
            if (out.resultPremium) log.merges.premium += 1;
            if (out.kind === 'fail') {
              if (out.defended) { log.merges.defended += 1; log.synergyTriggers.resonance += 1; }
              else log.merges.demoted += 1;
            }
          } else {
            // v4.4 같은 Phase 이종 Tier 합성: 1단 차 45/55 · 2단 차 20/70/10 (Catalyst 는 강등 확률에만 적용)
            const ho = computeHeteroOdds(a.tier, b.tier, useCatalyst);
            if (!ho) return null;
            if (ho.down <= 0) catalystUsed = false;
            const r = rollHetero(ho);
            hetero = { kind: r.kind, lo: ho.lo, hi: ho.hi };
            log.merges.hetero[r.kind] += 1;
            const hiItem = a.tier === ho.hi ? a : b;
            out = {
              kind: r.kind === 'up' ? 'success' : r.kind === 'keep' ? 'success' : 'fail',
              inputTier: ho.hi, resultTier: r.resultTier,
              resultPremium: r.kind === 'keep' && hiItem.premium, defended: false, boundary: tierPhase(r.resultTier) !== tierPhase(ho.hi),
            };
          }

          // 결과 종 → 식물 도감 등록. T10 은 인벤토리 고목으로 보관 (탐험 맵 정화 구획에 직접 식재)
          const sp = rollSpecies(out.resultTier);
          const plantDex = { ...s.plantDex };
          const newSpecies = !!sp && !(plantDex[sp.name] > 0);
          if (sp) plantDex[sp.name] = (plantDex[sp.name] ?? 0) + 1;
          let treeBag = s.treeBag;
          if (out.resultPremium) prem[out.resultTier] += 1;
          else inv[out.resultTier] += 1;
          if (out.resultTier >= MAX_TIER) treeBag = [...treeBag, { sp: sp?.name ?? '고목', prem: out.resultPremium }];
          set({
            inv, prem, plantDex, treeBag, log,
            catalyst: catalystUsed ? s.catalyst - 1 : s.catalyst,
          });
          return { ...out, catalystUsed, species: sp?.name, newSpecies, hetero };
        },

        plantToCell: (tier, count) => {
          const s = get();
          if (tier >= MAX_TIER) return get().plantTree(s.explore.selected[s.explore.cls]);
          const cls = s.explore.cls;
          const idx = sectorReachable(s.explore.cleared[cls], s.explore.selected[cls]) ? s.explore.selected[cls] : 1;
          const inv = [...s.inv];
          const prem = [...s.prem];
          const n = Math.min(count, inv[tier] + prem[tier]);
          if (n <= 0) return false;
          const fromInv = Math.min(n, inv[tier]);
          inv[tier] -= fromInv; prem[tier] -= n - fromInv;
          const mods = computeModifiers(s.deck);
          const before = cfrPowerMult(s, cls, idx, mods);
          const key = cellKey(cls, idx);
          const cells = { ...s.cells, [key]: addToCell(s.cells[key], tier, n, s.gameTime) };
          set({ inv, prem, cells, planted: plantedFromCells(cells), log: { ...s.log, cellPlants: s.log.cellPlants + n } });
          const after = cfrPowerMult(get(), cls, idx, mods);
          get().pushToast('success', `Cell ${cls}-${idx} 식재 · ${tierLabel(tier)} ×${n}`, [
            `Cell CFR +${(after.sector - before.sector).toFixed(1)} g/hr → 전장 공격력 +${Math.round((after.final / before.final - 1) * 100)}% (홈그라운드 ${fmtMult(after.local)})`,
            `전체 보정 ${fmtMult(after.global)} × 구획 홈그라운드 ${fmtMult(after.local)} = ${fmtMult(after.final)}`,
          ]);
          return true;
        },

        plantTree: (idx) => {
          const s = get();
          const cls = s.explore.cls;
          if (s.inv[MAX_TIER] + s.prem[MAX_TIER] <= 0) { get().pushToast('error', 'T10 고목 없음', ['P3 종자 T9 합성으로 고목을 얻으세요']); return false; }
          if (!s.explore.cleared[cls].includes(idx)) { get().pushToast('error', '정화 완료 구획에만 식재', [`구획 ${cls}-${idx} 미정화`]); return false; }
          const key = cellKey(cls, idx);
          const have = s.cells[key]?.tiers[MAX_TIER]?.n ?? 0;
          if (have >= SANCTUARY.maxTreesPerSector) { get().pushToast('error', '성소 배치 상한', [`구획당 최대 ${SANCTUARY.maxTreesPerSector}그루`]); return false; }
          const inv = [...s.inv];
          const prem = [...s.prem];
          const bag = [...s.treeBag];
          const usePrem = inv[MAX_TIER] <= 0;
          if (usePrem) prem[MAX_TIER] -= 1; else inv[MAX_TIER] -= 1;
          const bi = bag.findIndex((b) => b.prem === usePrem);
          const item = bi >= 0 ? bag.splice(bi, 1)[0] : { sp: rollSpecies(MAX_TIER)?.name ?? '고목', prem: usePrem };
          const mods = computeModifiers(s.deck);
          const before = cfrPowerMult(s, cls, idx, mods);
          const cells = { ...s.cells, [key]: addToCell(s.cells[key], MAX_TIER, 1, s.gameTime, item.prem ? 1 : 0, item.sp) };
          const am = AMAZON_SPECIES.find((x) => item.sp.includes(x.ko) || (x.id === 'kapok' && item.sp.includes('케이바')) || (x.id === 'cedrela' && item.sp.includes('케드레라')) || (x.id === 'acai' && item.sp.includes('이리아르테')));
          const amazon = am ? { ...s.amazon, [am.id]: (s.amazon[am.id] ?? 0) + 1 } : s.amazon;
          set({
            inv, prem, treeBag: bag, cells, amazon, planted: plantedFromCells(cells), plantedPremiumP4: premTreesFromCells(cells),
            log: { ...s.log, t10Planted: s.log.t10Planted + 1, cellPlants: s.log.cellPlants + 1 },
          });
          const after = cfrPowerMult(get(), cls, idx, mods);
          const trees = treesInClass(get().cells, cls);
          get().pushToast('success', `🌳 ${item.sp}${item.prem ? ' ✦' : ''} 고목 식재 · 구획 ${cls}-${idx} 성소`, [
            `Cell CFR +${(after.sector - before.sector).toFixed(1)} g/hr → 전장 공격력 +${Math.round((after.final / before.final - 1) * 100)}% (홈그라운드 ${fmtMult(after.local)})`,
            `구획 성소 ${have + 1}/${SANCTUARY.maxTreesPerSector}그루 · 체급 ${cls} 고목 ${trees}/${SCALE_PROMOTION_TREES[cls]}그루`,
          ]);
          get().checkPromotion();
          return true;
        },

        checkPromotion: () => {
          const s = get();
          const cls = s.explore.unlockedCls;
          if (cls >= 3) return null;
          const boss = s.explore.cleared[cls].includes(MAP.cols * MAP.rows);
          const trees = treesInClass(s.cells, cls);
          if (!boss || trees < SCALE_PROMOTION_TREES[cls]) return null;
          const next = (cls + 1) as ClassId;
          set({ explore: { ...s.explore, unlockedCls: next }, log: { ...s.log, promotions: s.log.promotions + 1 } });
          get().pushToast('success', `체급 ${next} 승급 해금!`, [`최종 관문 보스 ✓ · 고목 식재 ${trees}/${SCALE_PROMOTION_TREES[cls]}그루 ✓`, '탐험 맵 상단에서 전환 가능']);
          return next;
        },
        cheatTree: (n) => {
          const s = get();
          const inv = [...s.inv];
          inv[MAX_TIER] += n;
          const bag = [...s.treeBag];
          const plantDex = { ...s.plantDex };
          for (let i = 0; i < n; i++) { const sp = rollSpecies(MAX_TIER)?.name ?? '고목'; bag.push({ sp, prem: false }); plantDex[sp] = (plantDex[sp] ?? 0) + 1; }
          set({ inv, treeBag: bag, plantDex });
          get().pushToast('success', `T10 고목 ${n}그루 지급`, ['월드 › 탐험 맵 › 정화 구획 선택 → [고목 식재]']);
        },
        cheatFinalBoss: () => {
          const s = get();
          const cls = s.explore.cls;
          const fin = MAP.cols * MAP.rows;
          const cleared = Array.from(new Set([...s.explore.cleared[cls], fin])).sort((x, y) => x - y);
          set({ explore: { ...s.explore, cleared: { ...s.explore.cleared, [cls]: cleared } } });
          get().pushToast('info', `체급 ${cls} 최종 관문 보스(구획 ${fin}) 격파 처리`, [`승급 조건: 고목 ${treesInClass(s.cells, cls)}/${SCALE_PROMOTION_TREES[cls]}그루`]);
          get().checkPromotion();
        },

        buyCatalyst: (currency) => {
          const mods = computeModifiers(get().deck);
          const cost = catalystCost(currency, mods);
          const paid = spend(currency, cost);
          if (!paid) {
            get().pushToast('error', `${currency === 'cg' ? 'Cg' : 'Gold'} 부족`, [`필요 ${cost.toLocaleString()}`]);
            return;
          }
          set({ catalyst: get().catalyst + 1 });
          get().pushToast('success', 'Catalyst +1', receipt(currency, cost, paid.refund));
        },

        compostInput: (tier, count) => {
          // FROZEN: 비연소 부숙 원칙 — P1~P2(T1~T6)만 투입. P3(T7~T9)·T10 원천 차단.
          if (tier < 1 || tier > COMPOST.maxTier) {
            get().pushToast('error', '투입 불가', ['P3 이상 및 고목은 부숙 투입 불가']);
            return false;
          }
          const s = get();
          const n = Math.min(count, s.inv[tier]);
          if (n <= 0) return false;
          const mods = computeModifiers(s.deck);
          const add = COMPOST.fuelMinPerTier[tier] * mods.compostDurationMult * n;
          const fuelMin = Math.min(COMPOST.maxFuelMin, s.compost.fuelMin + add);
          const inv = [...s.inv];
          inv[tier] -= n;
          set({ inv, compost: { ...s.compost, fuelMin }, log: { ...s.log, compostInputs: s.log.compostInputs + n } });
          get().pushToast('info', `부숙조 투입 · ${tierLabel(tier)} ×${n}`, [`가동 시간 +${Math.round(add)}분`]);
          return true;
        },

        setCompostAdvanced: (on) => {
          const s = get();
          if (on === s.compost.advanced) return;
          if (on) {
            const cost = advancedSwitchCost(computeModifiers(s.deck));
            const paid = spend('gold', cost);
            if (!paid) {
              get().pushToast('error', 'Gold 부족', [`고급 전환 ${cost} Gold 필요`]);
              return;
            }
            get().pushToast('warn', '고급 부숙 ×5.0 전환', [...receipt('gold', cost, paid.refund), '가동 시간 2배 속도로 소모']);
          }
          set({ compost: { ...get().compost, advanced: on } });
        },

        harvestNursery: () => {
          const s = get();
          const stored = s.nursery.stored;
          if (stored <= 0) return;
          const mods = computeModifiers(s.deck);
          const compostOn = s.compost.fuelMin > 0;
          const raw = stored * mods.nurseryYieldMult;
          let count = Math.floor(raw) + (Math.random() < raw - Math.floor(raw) ? 1 : 0);
          let doubles = 0;
          if (compostOn && mods.compostDoubleChance > 0) {
            for (let i = 0; i < count; i++) if (Math.random() < mods.compostDoubleChance) doubles += 1;
          }
          count += doubles;
          const t2Chance = NURSERY.baseT2Chance + mods.nurseryT2BonusPp / 100;
          const inv = [...s.inv];
          let t1 = 0, t2 = 0;
          for (let i = 0; i < count; i++) {
            if (Math.random() < t2Chance) { inv[2] += 1; t2 += 1; } else { inv[1] += 1; t1 += 1; }
          }
          const synergyTriggers = { ...s.log.synergyTriggers, ferment: s.log.synergyTriggers.ferment + doubles };
          set({ inv, nursery: { ...s.nursery, stored: 0 }, log: { ...s.log, harvests: s.log.harvests + 1, synergyTriggers } });
          const lines = [`${tierLabel(1)} +${t1}`, `${tierLabel(2)} +${t2}`];
          if (doubles > 0) lines.push(`녹색 발효 가속 더블 ×${doubles}`);
          get().pushToast('success', 'Nursery 수확', lines);
        },

        activateOvercharge: () => {
          const s = get();
          if (!computeModifiers(s.deck).hasOvercharge) return;
          if (s.gameTime < s.tesla.readyAt) return;
          set({ tesla: { activeUntil: s.gameTime + TESLA.durationMin * MIN, readyAt: s.gameTime + TESLA.cooldownMin * MIN } });
          get().showCutin('tesla', '부숙 엔진 과충전!');
          get().pushToast('warn', '과충전 가동', [`${TESLA.durationMin}분간 생산 ×${TESLA.mult}`]);
        },

        cheatItems: (tier, n) => {
          const inv = [...get().inv];
          inv[tier] += n;
          set({ inv });
        },
        cheatCatalyst: (n) => set({ catalyst: get().catalyst + n }),
        cheatCg: (n) => set({ cg: get().cg + n }),
        resetCooldowns: () => set({ tending: freshState().tending }),
        resetAll: () => set({ ...freshState() }),

        bumpSynergy: (id) => {
          const s = get();
          set({ log: { ...s.log, synergyTriggers: { ...s.log.synergyTriggers, [id]: s.log.synergyTriggers[id] + 1 } } });
        },
        pushToast: (variant, title, lines) => {
          const toast: Toast = { id: toastSeq++, variant, title, lines };
          set({ toasts: [...get().toasts.slice(-2), toast] });
        },
        dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
        showCutin: (id, caption) => set({ cutin: { id, key: cutinSeq++, caption } }),
        clearCutin: () => set({ cutin: null }),
      };
    },
    {
      name: 'forefore-mvp-v4',
      version: 6,
      migrate: (persisted, version) => {
        const base = freshState();
        const p = (persisted ?? {}) as Partial<PersistedState>;
        const merged = {
          ...base, ...p,
          forge: p.forge ?? {},
          log: {
            ...base.log, ...(p.log ?? {}), runs: { ...base.log.runs, ...(p.log?.runs ?? {}) }, explore: { ...base.log.explore, ...(p.log?.explore ?? {}) }, forest: { ...base.log.forest, ...(p.log?.forest ?? {}) },
            merges: { ...base.log.merges, ...(p.log?.merges ?? {}), hetero: { ...base.log.merges.hetero, ...(p.log?.merges?.hetero ?? {}) } },
          },
        } as PersistedState;
        if (version < 3) {
          // v4.0 → v4.1: 기존 해금 위인은 10조각(소집 완료)으로 이관, 온보딩 생략
          const fragments: Record<string, number> = {};
          for (const id of merged.unlocked) fragments[id] = FRAGMENTS.complete;
          const garage = freshGarage();
          garage.seats[0] = merged.deck.find((d) => !!d && merged.unlocked.includes(d)) ?? null;
          Object.assign(merged, { fragments, onboarded: true, garage, explore: freshExplore(), absorbed: { ...EMPTY_ABSORBED }, fxMinimal: false, bossTestNext: false });
        }
        if (version < 4) {
          // v4.1 → v4.2: 흡수 스탯 구조 변경 (해충·드론·정령 카운트 → 도감) + 해충 이속 0.05% → 0.01% 재계산
          const old = ((p as { absorbed?: Record<string, number> }).absorbed ?? {}) as Record<string, number>;
          const bestiary = freshBestiary();
          bestiary.pest.kills = Math.round(old.pests ?? 0);
          bestiary.drone.kills = Math.round(old.drones ?? 0);
          bestiary.ember.kills = Math.round(old.spirits ?? 0);
          const absorbed = addAbsorb(EMPTY_ABSORBED, {
            speedPct: bestiary.pest.kills * (THREATS.pest.absorb.speedPct ?? 0),
            hp: old.hp ?? 0,
            atkPct: old.atkPct ?? 0,
          });
          Object.assign(merged, { absorbed, bestiary });
        }
        if (version < 5) {
          // v4.2 → v4.3: 좌석 배열 길이 정규화 (출격은 squadSeats 가 탈것 좌석 수로 자름 — 배치·조각·단련·스탯은 그대로 유지)
          const g = merged.garage ?? freshGarage();
          merged.garage = { ...g, seats: Array.from({ length: MAX_SQUAD }, (_, i) => g.seats?.[i] ?? null) };
        }
        if (version < 6) {
          // v4.3 → v4.4: 전역 식재 → 체급 1 · 구획 1 Cell 로 이관 (식재 시 쓰인 Phase 최상위 Tier 로 환산 · 성숙도 50%부터)
          const pl = p.planted ?? base.planted;
          const now = merged.gameTime ?? 0;
          const tiers: Record<number, CellGroup> = {};
          if (pl.P1 > 0) tiers[3] = { n: pl.P1, t0: now, boost: 0 };
          if (pl.P2 > 0) tiers[6] = { n: pl.P2, t0: now, boost: 0 };
          if (pl.P3 > 0) tiers[9] = { n: pl.P3, t0: now, boost: 0 };
          if (pl.P4 > 0) tiers[MAX_TIER] = { n: pl.P4, t0: now, boost: 0, prem: Math.min(pl.P4, p.plantedPremiumP4 ?? 0) };
          merged.cells = Object.keys(tiers).length ? { [cellKey(1, 1)]: { tiers } } : initialCells();
          merged.plantDex = {};
          const inv = Array.from({ length: MAX_TIER + 1 }, (_, i) => merged.inv?.[i] ?? 0);
          const prem = Array.from({ length: MAX_TIER + 1 }, (_, i) => merged.prem?.[i] ?? 0);
          merged.inv = inv; merged.prem = prem;
          merged.treeBag = Array.from({ length: inv[MAX_TIER] + prem[MAX_TIER] }, (_, i) => ({ sp: rollSpecies(MAX_TIER)?.name ?? '고목', prem: i >= inv[MAX_TIER] }));
        }
        merged.cells = merged.cells ?? initialCells();
        merged.plantDex = merged.plantDex ?? {};
        merged.treeBag = merged.treeBag ?? [];
        merged.planted = plantedFromCells(merged.cells);
        merged.plantedPremiumP4 = premTreesFromCells(merged.cells);
        merged.bestiary = { ...freshBestiary(), ...(merged.bestiary ?? {}) };
        merged.absorbed = { ...EMPTY_ABSORBED, ...(merged.absorbed ?? {}) };
        return merged;
      },
      partialize: (s) => {
        const { toasts, cutin, ...rest } = s;
        void toasts; void cutin;
        return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as unknown as PersistedState;
      },
    },
  ),
);

export function useMods(): DeckModifiers {
  const deck = useGameStore((s) => s.deck);
  return useMemoDeck(deck);
}

// 덱 배열 참조가 같으면 같은 모디파이어 객체 재사용
let lastDeck: (string | null)[] | null = null;
let lastMods: DeckModifiers | null = null;
function useMemoDeck(deck: (string | null)[]): DeckModifiers {
  if (deck !== lastDeck || !lastMods) {
    lastDeck = deck;
    lastMods = computeModifiers(deck);
  }
  return lastMods;
}

export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}
