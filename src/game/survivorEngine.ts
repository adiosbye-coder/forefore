// S-08 v4.2 「아마존 숲 수호 런」 — 탐험·관문 지형 맵 + 탈것 스쿼드 + 덩굴 훅 + 오버타임
// v4.2: 생태 위협 6종 + 관문 보스 2종 · 관문 장벽 복구/경보 증원 · 황토 타일 톤 · 식물 이미지 숲 지원
// v4.3: 좌석 상한 + 위인 교체 모달 · 루팅 가시성 · 비/물 공격 지면 복원 · 내 숲 전장 혜택(P1~P4) + 기여도 집계
// v4.4: 탄소 정화력 배수(Cell CFR → 공격력) · 고목 성소(어그로 해제·중립 휴식·경계 소멸·보스 튕김) · Fly-to-HUD · 역할군 특수 효과
import { SURVIVOR, SYNERGIES, type PhaseId, type SynergyId } from '../data/game_constants';
import { FRAGMENTS, ROLE_EFFECTS, WEAPONS, forgeMults, joinPowerMult, type WeaponDef, type WeaponKind } from '../data/prospector_weapons';
import { PROSPECTORS, PROSPECTOR_MAP, type DeckModifiers } from '../engine/deckModifiers';
import {
  CLASSES, HOOK, MAP, OVERTIME, POWER_COLOR, SANCTUARY, SECTOR_RULES, bandOf, isBossSector, sectorCol, sectorIdx, sectorRewardMult,
  sectorRow, sectorScale, durabilityScale, type ClassId, type PowerBand,
} from '../data/sectors_config';
import { ABSORB_CAP, EMPTY_ABSORBED, THREATS, addAbsorb, bossKindOf, type Absorbed, type ThreatId } from '../data/threats';
import { PHASE_HEX, guardianTree, phasePlant, plantUrl, speciesPlant } from '../data/plant_art';
import { PLANT_ASSETS, type PlantAsset } from '../data/plant_assets';

const PLANT_BY_NAME: Record<string, PlantAsset> = Object.fromEntries(PLANT_ASSETS.P4.map((a) => [a.name, a]));
import { MAX_SQUAD, TERRAIN_SPEED, VEHICLE_MAP, vehicleMults, type MoveMode, type VehicleAttack, type VehicleDef } from '../data/vehicles_mvp';
import { T, getWorld, type ChestKind, type SectorMeta } from '../engine/terrainGenerator';
import { bossThreat, sectorThreat } from '../engine/powerRating';
import { sfx } from './audio';

// ───────────────────────── types ─────────────────────────
type EnemyKind = ThreatId | 'gate';
type MobKind = Exclude<ThreatId, 'logger' | 'firecore'>;
const isBossKind = (k: EnemyKind) => k === 'logger' || k === 'firecore';

interface GateInfo { a: number; b: number; tiles: number[]; sealed: boolean; vertical: boolean; lastHit: number; alarms: number; touched: boolean }
interface Enemy {
  id: number; kind: EnemyKind;
  x: number; y: number; r: number;
  hp: number; maxHp: number; speed: number; dmg: number; bio: number;
  flash: number; kbx: number; kby: number;
  slowT: number; slowAmt: number; stunT: number; hooked: number;
  dashT: number; dashCd: number; dvx: number; dvy: number;
  hitAt: Record<string, number>;
  dead: boolean; wob: number; flying: boolean; sector: number;
  /** 원거리·보스 탄막 / 소환 타이머 */
  shotCd: number; summonCd: number;
  /** 대형 벌목기 돌진 예고선 (남은 시간 · 방향) */
  tele: { t: number; ax: number; ay: number } | null;
  gate?: GateInfo;
  /** v4.3 P2 포자 둔화 표식 (남은 시간) — 이속 -40% · 받는 피해 +20% */
  padT?: number;
  /** v4.4 성소 어그로 해제 시 되돌아갈 원래 위치 */
  hx: number; hy: number;
}
/** v4.4 고목 성소 (내 식재 · 공용 NPC) */
interface Sanctuary {
  idx: number; x: number; y: number; r: number; trees: number; owner: string | null; arts: (PlantAsset | null)[]; phase: number;
  /** v4.5 남은 불(진입 횟수) · 비활성 재충전 남은 초 · 완전 이탈 후 경과 초 · 플레이어 내부 여부 */
  fires: number; cd: number; outT: number; inside: boolean;
}
/** v4.4 Fly-to-HUD 비행 아이콘 (캔버스 화면 좌표) */
export interface FlyItem { kind: 'gold' | 'seed' | 'frag'; x: number; y: number; value: number; count: number; pid?: string }
/** v4.3 피해 출처 (내 숲 기여도 집계) */
type DmgSrc = 'squad' | 'turret' | 'tree';
/** v4.3 물 공격·숲 녹화로 복원된 지면 패치 */
interface Wet { x: number; y: number; r: number; age: number; seed: number; water: boolean }
interface EShot { x: number; y: number; vx: number; vy: number; r: number; dmg: number; life: number; color: string; dead: boolean }
interface Pool { x: number; y: number; r: number; life: number; max: number }

type ProjKind = 'pea' | 'peaSmall' | 'leaf' | 'spore' | 'seed' | 'bullet' | 'pellet' | 'beam';
interface Projectile {
  kind: ProjKind; x: number; y: number; vx: number; vy: number; r: number;
  dmg: number; pierce: number; life: number; t: number;
  hit: Set<number>; split: number; returning: boolean; trail: number; color: string; dead: boolean; dim: boolean;
  src?: DmgSrc;
}
interface Strike { kind: 'rain' | 'root' | 'hand' | 'mortar'; x: number; y: number; r: number; delay: number; total: number; dmg: number; kb: number; color: string; dim: boolean }
interface Wave { x: number; y: number; r: number; maxR: number; speed: number; dmg: number; kb: number; hit: Set<number>; color: string; width: number; slow?: number; dim: boolean; src?: DmgSrc }
interface Zone { x: number; y: number; r: number; life: number; maxLife: number; dmg: number; color: string; dim: boolean }
interface Pickup { kind: 'bio' | 'seed' | 'gold' | 'frag'; x: number; y: number; vx: number; vy: number; value: number; attracted: boolean; dead: boolean; t: number; pid?: string }
interface Chest { sector: number; x: number; y: number; kind: ChestKind; opened: boolean; pulling: boolean }
interface JoinSpot { sector: number; x: number; y: number; used: boolean }

type FxBody =
  | { kind: 'particle'; x: number; y: number; vx: number; vy: number; color: string; size: number }
  | { kind: 'text'; x: number; y: number; text: string; color: string; size: number }
  | { kind: 'bolt'; pts: { x: number; y: number }[]; color: string }
  | { kind: 'arc'; x: number; y: number; r: number; a: number; spread: number; color: string }
  | { kind: 'ring'; x: number; y: number; r: number; color: string }
  | { kind: 'column'; x: number; y: number; r: number; color: string }
  | { kind: 'spike'; x: number; y: number; r: number; color: string }
  | { kind: 'vine'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'rainfx'; x: number; y: number; r: number }
  | { kind: 'bloom'; x: number; y: number; color: string; size: number };
type Fx = FxBody & { life: number; max: number; dim?: boolean };

type AnyKind = WeaponKind | VehicleAttack;
interface WDef extends Omit<WeaponDef, 'kind'> { kind: AnyKind }
interface WeaponInst {
  def: WDef; pid: string; slot: number; joined: boolean; fragMult: number;
  stage: number; dmgMult: number; cdMult: number; areaMult: number; extra: number;
  timer: number; transcended: boolean; forgeDmg: number; forgeCd: number;
}

export interface AwakenCard {
  key: string;
  kind: 'weapon' | 'basic' | 'transcend';
  title: string;
  desc: string;
  pid?: string;
  stat?: 'power' | 'proj' | 'cd' | 'area';
  basic?: 'magnet' | 'speed' | 'heal';
  synergy?: SynergyId;
  nextStage?: number;
}

export interface Bucket { seeds: number; gold: number; cg: number; frags: Record<string, number> }
const emptyBucket = (): Bucket => ({ seeds: 0, gold: 0, cg: 0, frags: {} });

export interface HudState {
  time: number; hp: number; maxHp: number; overheat: number;
  gate: { hpPct: number; regen: boolean } | null;
  bio: number; bioNeed: number; awaken: number;
  kills: number; seeds: number; gold: number; frags: number;
  boss: { name: string; kind: ThreatId; hp: number; maxHp: number; band: PowerBand } | null;
  weapons: { pid: string; name: string; stage: number; transcended: boolean; slot: number; joined: boolean }[];
  sector: { idx: number; kills: number; need: number; cleared: boolean; boss: boolean; features: string[] };
  overtime: number; rewardMult: number; nextCheckpoint: number;
  hookCd: number;
  band: PowerBand;
  squadCount: number;
  /** v4.3 탑승 좌석 상한 (현재 탈것 좌석 수 · 면허 +1) */
  seatCap: number;
  /** v4.4 고목 성소 안 (평화 · 중립) */
  peace: string | null;
  /** v4.5 현재 성소 남은 불 (성소 안일 때) */
  peaceFires: number;
  timerPaused: boolean;
  /** v4.4 탄소 정화력 배수 */
  cfrMult: number;
}

/** v4.3 「내 숲 기여도」 */
export interface ForestReport {
  planted: Record<PhaseId, number>;
  squadDmg: number; forestDmg: number; turretDmg: number; shockDmg: number; padDmg: number;
  shockCount: number; slowed: number; rainHeal: number; treeHeal: number; wetPatches: number; mossPatches: number;
}

/** v4.3 좌석이 가득 찬 상태에서 새 위인을 만났을 때 (런 일시정지) */
export interface SwapRequest {
  pid: string; name: string; frags: number; caption: string; cap: number;
  members: { pid: string; name: string; joined: boolean; stage: number; leader: boolean }[];
}

export interface RunResult {
  safeReturn: boolean; died: boolean; time: number; overtime: number;
  kills: number; base: Bucket; ot: Bucket;
  cleared: number[]; gateBossKills: number[]; classUnlock: boolean; chestsOpened: number[];
  absorbed: Absorbed; awakenings: number; transcends: number; hooks: number; joins: string[];
  /** v4.2 위협요소별 정화 수 */
  killsBy: Partial<Record<ThreatId, number>>;
  /** v4.2 관문 돌파 수 · 첫 돌파 시각 · 마지막으로 타격했으나 못 깬 관문 */
  gatesBroken: number; firstGateAt: number | null; alarms: number;
  gateLeft: { a: number; b: number; hpPct: number } | null;
  /** 런 종료 시 위치한 구획 */
  endSector: number;
  /** v4.3 내 숲 기여도 */
  forest: ForestReport;
  /** v4.3 교체 탑승 횟수 */
  swaps: number;
  /** 호환 필드 */
  victory: boolean; bossKilled: boolean; seeds: number; gold: number;
}

export interface CheckpointInfo { overtime: number; nextMult: number; base: Bucket; ot: Bucket }

export interface SquadSeat { pid: string; frags: number; forge: number }
export interface EngineConfig {
  phase: PhaseId;
  cls: ClassId;
  startSector: number;
  cleared: number[];
  openedChests: number[];
  squad: SquadSeat[];
  fragments: Record<string, number>;
  forge: Record<string, number>;
  vehicleId: string;
  vehicleStage: number;
  mods: DeckModifiers;
  planted: Record<PhaseId, number>;
  /** v4.2 Cell 식재 아마존 종 (P4 수호목 이미지) */
  amazon?: Record<string, number>;
  absorbed: Absorbed;
  fxMinimal: boolean;
  bossTest?: boolean;
  /** v4.3 동시 탑승 상한 = seatCount(탈것, 면허) */
  seatCap?: number;
  /** v4.4 Cell CFR → 전장 공격력 치환 (전체 보정 × 출격 구획 홈그라운드) */
  cfrMult?: { global: number; local: number; final: number };
  /** v4.4 고목 성소 배치 (내 식재 + 공용) */
  sanctuaries?: { idx: number; trees: number; owner: string | null; species: string[] }[];
}
export interface EngineCallbacks {
  onHud: (h: HudState) => void;
  onAwaken: (cards: AwakenCard[]) => void;
  onCutin: (pid: string, caption: string) => void;
  onCheckpoint: (info: CheckpointInfo) => void;
  onEnd: (r: RunResult) => void;
  /** v4.3 좌석 만석 → 위인 교체 모달 (미지정 시 자동 「조각만 수령」) */
  onSwap?: (req: SwapRequest) => void;
  /** v4.4 자원 흡수 → HUD 카운터로 날아가는 아이콘 (프레임당 최대 6개로 묶음) */
  onFly?: (items: FlyItem[]) => void;
}

// ───────────────────────── forest support ─────────────────────────
/** v4.3 Cell 식재 → 전장 혜택. P1 고정 이속+15%·자석+25% / P2 포자 둔화 지대 / P3 씨앗 터렛 / P4 수호목 12초 충격파 */
export function forestSupport(planted: Record<PhaseId, number>, mods: DeckModifiers) {
  const F = SURVIVOR.forest;
  const boost = mods.activeSynergies.includes('rainforest') ? F.rainforestBoost : 1;
  const trees = planted.P4;
  const p1 = planted.P1 > 0;
  return {
    boost,
    p1,
    speedPct: p1 ? F.p1SpeedPct : 0,
    magnetPct: p1 ? F.p1MagnetPct : 0,
    grass: Math.min(1, planted.P1 / 20),
    pads: Math.min(F.padMax, planted.P2),
    turrets: Math.min(F.turretMax, planted.P3),
    trees,
    shockInterval: trees > 0 ? F.shockInterval : 0,
    shockDmg: trees > 0 ? F.shockDmg * (1 + 0.3 * (trees - 1)) * mods.p4CfrMult * boost : 0,
    shockHeal: trees > 0 ? F.shockHeal + 2 * Math.min(5, trees - 1) : 0,
    turretDmg: F.turretDmg * boost,
  };
}

const SYN_TAGS: Record<SynergyId, string[]> = {
  resonance: ['#합성'], ferment: ['#부숙'], rainforest: ['#생태'], scale: ['#경제', '#생산'],
};
const STAT_LABEL = { power: '위력 +35%', proj: '발사체 +1', cd: '쿨타임 -20%', area: '범위 +25%' } as const;
const AREA_KINDS = new Set<AnyKind>(['rain', 'scythe', 'hammer', 'bell', 'heal', 'multiplier', 'hand', 'aura', 'roots', 'mortar', 'splash']);

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const randi = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const TAU = Math.PI * 2;
const TS = MAP.tile;
const S = MAP.sectorTiles;
const SPX = S * TS; // 구획 한 변(px)
const FW = 72; // flow-field 창 (타일)

let activeEngine: SurvivorEngine | null = null;
/** 디버그 패널에서 현재 런 엔진 접근 */
export const getActiveEngine = () => activeEngine;

function vehicleWeaponDef(v: VehicleDef): WDef {
  return {
    prospectorId: 'vehicle', name: v.attackName, desc: v.desc, kind: v.attack,
    baseDmg: v.baseDmg, baseCd: v.baseCd, baseArea: v.baseArea, baseCount: v.baseCount, maxCount: v.maxCount, color: v.color,
  };
}

// ───────────────────────── engine ─────────────────────────
export class SurvivorEngine {
  private ctx: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1;
  private raf = 0; private last = 0;
  private paused = false; private ended = false; private ending = -1; private destroyed = false;
  private ro: ResizeObserver;
  private t = 0;
  /** v4.5 런 시계 (남은 시간·오버타임 체크포인트) — 활성 성소 안에서는 정지 */
  private clock = 0;
  private cam = { x: 0, y: 0 };
  private shake = 0;
  private flashScreen = 0;
  private nextId = 1;

  // 월드
  private cls: ClassId;
  private meta: SectorMeta[];
  private W: number;
  private tiles: Uint8Array;
  private worldPx: number;
  private cleared = new Set<number>();
  private newlyCleared: number[] = [];
  private visited = new Set<number>();
  private sectorKills: Record<number, number> = {};
  private curSector = 1;
  private bossSpawnedFor = new Set<number>();
  private gates: Enemy[] = [];
  private chests: Chest[] = [];
  private spots: JoinSpot[] = [];
  private flow = new Int16Array(FW * FW);
  private flowQ = new Int32Array(FW * FW);
  private fx0 = 0; private fy0 = 0; private flowAcc = 1;
  private classUnlock = false;
  private gateBossKills: number[] = [];
  private chestsOpened: number[] = [];

  private vehicle: VehicleDef;
  private vMode: MoveMode;
  private player = { x: 0, y: 0, r: 15, hp: SURVIVOR.playerHp, maxHp: SURVIVOR.playerHp, inv: 0, dirX: 0, dirY: -1, speedMult: 1, magnetMult: 1, moving: false, fireT: 0, overheat: 0 };
  private atkMult = 1;
  private enemies: Enemy[] = [];
  private targets: Enemy[] = [];
  private projs: Projectile[] = [];
  private strikes: Strike[] = [];
  private waves: Wave[] = [];
  private zones: Zone[] = [];
  private pickups: Pickup[] = [];
  private fx: Fx[] = [];
  private weapons: WeaponInst[] = [];
  private turrets: { cd: number; aim: number; x: number; y: number; art: PlantAsset | null; kick: number }[] = [];
  private pads: { x: number; y: number; r: number; art: PlantAsset | null; pulse: number }[] = [];
  private treeArts: PlantAsset[] = [];
  private eshots: EShot[] = [];
  private pools: Pool[] = [];
  private dumpsSpawned = new Set<number>();
  private killsBy: Partial<Record<ThreatId, number>> = {};
  private gatesBroken = 0; private firstGateAt: number | null = null; private alarms = 0;
  private lastGate: Enemy | null = null;
  private paths: Uint8Array;
  private treePos = { x: 0, y: 0 };
  private forest: ReturnType<typeof forestSupport>;
  private shockTimer = 0;
  private turretBuff = 0;
  private dimNow = false;
  private fxMinimal: boolean;
  // v4.3
  private seatCap: number = MAX_SQUAD;
  private swapReq: SwapRequest | null = null;
  private swaps = 0;
  private wets: Wet[] = [];
  private wetBonus: Record<number, number> = {};
  private srcNow: DmgSrc = 'squad';
  private rep: ForestReport;
  private slowedIds = new Set<number>();
  private healAcc = 0; private healTxtT = 0; private trailT = 0;
  private startPulse = 0;
  private lootTxt: Record<string, { fx: Fx & { kind: 'text' }; v: number }> = {};
  // v4.4
  private cfrMult = { global: 1, local: 1, final: 1 };
  private sancs: Sanctuary[] = [];
  private peace: Sanctuary | null = null;
  private peaceHealAcc = 0; private peaceTxtT = 0;
  private sancVanish = 0; private sancBounce = 0; private sancHeal = 0;
  private flyQ: { kind: FlyItem['kind']; value: number; pid?: string }[] = [];
  private turretFx: { x: number; y: number; life: number }[] = [];

  private keys = new Set<string>();
  private joy = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };

  private bio = 0; private awakenCount = 0;
  private kills = 0; private transcends = 0;
  private base = emptyBucket(); private ot = emptyBucket();
  private runFrags: Record<string, number> = {};
  private absorbed: Absorbed;
  private gainedAbs: Absorbed = { ...EMPTY_ABSORBED };
  private transcended = new Set<SynergyId>();
  private spawnAcc = { pest: 0, sludge: 0, spore: 0, drone: 0, ember: 0 };
  private boss: Enemy | null = null;
  private hudAcc = 0; private bandAcc = 0;
  private band: PowerBand = 'orange'; private bossBand: PowerBand = 'orange';
  private overtime = 0; private nextCheckpoint: number = OVERTIME.base;
  private hookCd = 0; private hooks = 0;
  private joins: string[] = [];
  private banner: { text: string; sub: string; life: number; max: number; color: string } | null = null;
  private imgs: Record<string, { img: HTMLImageElement; ok: boolean }> = {};
  private plantImgs: Record<string, { img: HTMLImageElement; ok: boolean }> = {};
  private phaseCfg: (typeof SURVIVOR.phase)[PhaseId];

  constructor(private canvas: HTMLCanvasElement, private cfg: EngineConfig, private cb: EngineCallbacks) {
    this.ctx = canvas.getContext('2d')!;
    this.phaseCfg = SURVIVOR.phase[cfg.phase];
    this.forest = forestSupport(cfg.planted, cfg.mods);
    this.cls = cfg.cls;
    this.fxMinimal = cfg.fxMinimal;
    this.seatCap = Math.max(1, Math.min(MAX_SQUAD, cfg.seatCap ?? MAX_SQUAD));
    this.rep = { planted: { ...cfg.planted }, squadDmg: 0, forestDmg: 0, turretDmg: 0, shockDmg: 0, padDmg: 0, shockCount: 0, slowed: 0, rainHeal: 0, treeHeal: 0, wetPatches: 0, mossPatches: 0 };
    const world = getWorld(cfg.cls);
    this.meta = world.sectors;
    this.W = world.W;
    this.tiles = world.tiles.slice();
    this.paths = world.paths;
    this.worldPx = this.W * TS;
    for (const c of cfg.cleared) this.cleared.add(c);

    // 탈것 · 흡수 스탯
    this.vehicle = VEHICLE_MAP[cfg.vehicleId] ?? VEHICLE_MAP.kickboard;
    this.vMode = this.vehicle.mode;
    this.absorbed = { ...cfg.absorbed };
    this.cfrMult = cfg.cfrMult ?? { global: 1, local: 1, final: 1 };
    this.atkMult = (1 + this.absorbed.atkPct / 100) * this.cfrMult.final;
    this.player.maxHp = this.player.hp = SURVIVOR.playerHp + this.absorbed.hp;
    this.player.speedMult = (1 + this.forest.speedPct / 100) * (1 + Math.min(ABSORB_CAP.speedPct ?? 35, this.absorbed.speedPct) / 100);
    this.player.magnetMult = (1 + this.forest.magnetPct / 100) * cfg.mods.magnetMult * (1 + Math.min(ABSORB_CAP.magnetPct ?? 40, this.absorbed.magnetPct) / 100);

    // 시작 위치
    const sc = sectorCol(cfg.startSector), sr = sectorRow(cfg.startSector);
    this.player.x = (sc * S + 12) * TS; this.player.y = (sr * S + 12) * TS + 40;
    this.treePos = { x: this.player.x, y: this.player.y - 70 };
    this.curSector = cfg.startSector;

    // 무기: 탈것 기본 공격 + 탑승 스쿼드
    const vm = vehicleMults(cfg.vehicleStage);
    this.weapons.push({ def: vehicleWeaponDef(this.vehicle), pid: 'vehicle', slot: -1, joined: false, fragMult: 1, stage: 0, dmgMult: 1, cdMult: 1, areaMult: 1, extra: 0, timer: 0.3, transcended: false, forgeDmg: vm.dmg, forgeCd: vm.cd });
    cfg.squad.slice(0, this.seatCap).forEach((m) => this.addMember(m.pid, false));

    // 숲 지원
    // P3 씨앗 터렛: 출격 지점 주변에 뿌리내림 (플레이어가 멀어지면 재착근)
    for (let i = 0; i < this.forest.turrets; i++) {
      const a = (i / Math.max(1, this.forest.turrets)) * TAU - Math.PI / 2 + 0.4;
      this.turrets.push({ cd: rand(0, 1), aim: 0, x: this.player.x + Math.cos(a) * 78, y: this.player.y + Math.sin(a) * 78, art: phasePlant('P3', i * 3 + 1), kick: 0 });
    }
    // P1 이끼 카펫: 출격 지점
    if (this.forest.p1) for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; const d = i === 0 ? 0 : 70; this.addWet(this.player.x + Math.cos(a) * d, this.player.y + Math.sin(a) * d, i === 0 ? 70 : 48, false, true); }
    this.shockTimer = this.forest.shockInterval || 0;
    // 수호목: 식재된 아마존 종 이미지 (없으면 고목 일러스트)
    const species = Object.entries(cfg.amazon ?? {}).filter(([, n]) => n > 0).map(([id]) => speciesPlant(id)).filter((a): a is PlantAsset => !!a);
    for (let i = 0; i < Math.min(3, this.forest.trees); i++) {
      const g = guardianTree(i);
      this.treeArts.push(i === 0 && g ? g : species[i - 1] ?? g ?? species[0]);
    }
    this.treeArts = this.treeArts.filter(Boolean);
    for (const a of [...this.treeArts, ...this.turrets.map((t) => t.art)]) if (a) this.plantImg(a);

    // v4.4 고목 성소: 구획 중앙 가까운 빈 땅 · 지름 = 구획 너비 × 9%
    for (const sc0 of cfg.sanctuaries ?? []) {
      const pos = this.groundNear((sectorCol(sc0.idx) * S + 12) * TS, (sectorRow(sc0.idx) * S + 12) * TS);
      const arts = Array.from({ length: Math.min(3, Math.max(1, sc0.trees)) }, (_, i) => {
        const named = sc0.species[i] ? PLANT_BY_NAME[sc0.species[i]] : undefined;
        return named ?? guardianTree(sc0.idx + i * 3);
      });
      for (const a of arts) if (a) this.plantImg(a);
      this.sancs.push({ idx: sc0.idx, x: pos.x, y: pos.y, r: (SPX * SANCTUARY.diameterPct) / 2, trees: sc0.trees, owner: sc0.owner, arts, phase: Math.random() * TAU, fires: SANCTUARY.fires, cd: 0, outT: 99, inside: false });
    }

    // 관문 · 상자 · 합류 스팟
    this.buildGates();
    for (const m of this.meta) {
      if (m.deadEnd && !cfg.openedChests.includes(m.idx)) this.chests.push({ sector: m.idx, x: m.deadEnd.tx * TS, y: m.deadEnd.ty * TS, kind: m.deadEnd.kind, opened: false, pulling: false });
      if (m.joinSpot) this.spots.push({ sector: m.idx, x: m.joinSpot.tx * TS, y: m.joinSpot.ty * TS, used: false });
    }

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.resize();
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);

    this.enterSector(cfg.startSector, true);
    // 출격 직후 1.5초 「내 숲 지원」 배너 + 전장 오브젝트 위치 펄스
    this.startPulse = 1.2;
    this.setBanner(this.forestBannerText(), `${CLASSES[this.cls].name} · 구획 ${cfg.startSector} · ${this.meta[cfg.startSector - 1].features.join(' · ')}`, '#B9F6A0', 1.5);
    if (cfg.bossTest) this.debugSpawnBoss();
  }

  /** 주어진 좌표에서 가장 가까운 지상 이동 가능 지점 (나선 탐색) */
  private groundNear(x: number, y: number) {
    const ok = (px: number, py: number) => this.free(px, py, 30, 'ground') && this.tileAt(px, py) !== T.WATER && this.tileAt(px, py) !== T.FIRE;
    if (ok(x, y)) return { x, y };
    for (let r = TS; r < SPX / 2; r += TS / 2) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * TAU;
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (ok(px, py)) return { x: px, y: py };
      }
    }
    return { x, y };
  }

  private forestBannerText() {
    const f = this.forest, parts: string[] = [];
    if (this.cfrMult.final > 1.001) parts.push(`탄소 정화력 ×${this.cfrMult.final.toFixed(2)}`);
    if (f.p1) parts.push(`P1 이속+${f.speedPct}%`);
    if (f.pads) parts.push(`P2 포자 ${f.pads}곳`);
    if (f.turrets) parts.push(`P3 터렛 ${f.turrets}기`);
    if (f.trees) parts.push('P4 수호목');
    return parts.length ? `🌿 내 숲 지원: ${parts.join(' · ')}` : '🌿 내 숲 지원 없음 · Cell 식재 시 전장 지원';
  }

  private plantImg(a: PlantAsset) {
    if (!this.plantImgs[a.file]) {
      const rec = { img: new Image(), ok: false };
      rec.img.onload = () => { rec.ok = true; };
      rec.img.src = plantUrl(a);
      this.plantImgs[a.file] = rec;
    }
    return this.plantImgs[a.file];
  }
  private img(pid: string) {
    if (!this.imgs[pid] && PROSPECTOR_MAP[pid]) {
      const rec = { img: new Image(), ok: false };
      rec.img.onload = () => { rec.ok = true; };
      rec.img.src = `${import.meta.env.BASE_URL}assets/portraits/${encodeURIComponent(PROSPECTOR_MAP[pid].portrait)}`;
      this.imgs[pid] = rec;
    }
    return this.imgs[pid];
  }

  // ───────── lifecycle ─────────
  start() {
    activeEngine = this;
    this.last = performance.now();
    const loop = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused && !this.ended) this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() {
    this.destroyed = true;
    if (activeEngine === this) activeEngine = null;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
  }
  private resize() {
    const host = this.canvas.parentElement ?? this.canvas;
    const rect = host.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, rect.width); this.h = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
  }

  // ───────── input ─────────
  private local(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private onDown = (e: PointerEvent) => {
    sfx.ensure();
    if (this.joy.active) return;
    const p = this.local(e);
    this.canvas.setPointerCapture?.(e.pointerId);
    this.joy = { active: true, id: e.pointerId, ox: p.x, oy: p.y, x: p.x, y: p.y };
  };
  private onMove = (e: PointerEvent) => {
    if (!this.joy.active || e.pointerId !== this.joy.id) return;
    const p = this.local(e);
    this.joy.x = p.x; this.joy.y = p.y;
  };
  private onUp = (e: PointerEvent) => {
    if (e.pointerId === this.joy.id) this.joy.active = false;
  };
  private onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { e.preventDefault(); this.keys.add(k); sfx.ensure(); }
    if (k === ' ' || e.code === 'Space') { e.preventDefault(); this.hook(); }
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()); };

  setFxMinimal(v: boolean) { this.fxMinimal = v; }

  // ───────── 스쿼드 ─────────
  private squadCount() { return this.weapons.filter((w) => w.slot >= 0).length; }
  private inSquad(pid: string) { return this.weapons.some((w) => w.pid === pid); }
  private totalFrags(pid: string) { return (this.cfg.fragments[pid] ?? 0) + (this.runFrags[pid] ?? 0); }

  private addMember(pid: string, joined: boolean) {
    const def = WEAPONS[pid];
    if (!def || this.inSquad(pid) || this.squadCount() >= this.seatCap) return false;
    const f = forgeMults(this.cfg.forge[pid] ?? 0);
    const frags = this.totalFrags(pid);
    this.weapons.push({
      def, pid, slot: this.squadCount(), joined, fragMult: joined ? joinPowerMult(frags) : 1,
      stage: 0, dmgMult: 1, cdMult: 1, areaMult: 1, extra: 0, timer: rand(0.2, 0.6), transcended: false,
      forgeDmg: frags >= FRAGMENTS.complete ? f.dmg : 1, forgeCd: frags >= FRAGMENTS.complete ? f.cd : 1,
    });
    this.img(pid);
    return true;
  }

  /** 합류 후보: 스쿼드 밖 · 미완성(1~9조각) 우선 */
  private pickJoinPid(): string | null {
    // v4.3: 이미 탑승 중인 위인도 낮은 확률로 등장 (→ 이번 런 스킬 위력 +25%)
    const out = PROSPECTORS.filter((p) => WEAPONS[p.id]);
    if (out.length === 0) return null;
    const w = out.map((p) => { if (this.inSquad(p.id)) return 1.5; const f = this.totalFrags(p.id); return f >= FRAGMENTS.complete ? 1 : f >= 1 ? 5 : 2; });
    return out[this.weighted(w)].id;
  }
  /** 조각 드롭 대상: 미완성 우선 */
  private pickFragPid(): string {
    const w = PROSPECTORS.map((p) => { const f = this.totalFrags(p.id); return f >= FRAGMENTS.complete ? 1 : f >= 1 ? 4 : 2; });
    return PROSPECTORS[this.weighted(w)].id;
  }
  private weighted(w: number[]) {
    const sum = w.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i; }
    return w.length - 1;
  }

  private gainFrag(pid: string, n: number) {
    this.runFrags[pid] = (this.runFrags[pid] ?? 0) + n;
    const b = this.overtime > 0 ? this.ot : this.base;
    b.frags[pid] = (b.frags[pid] ?? 0) + n;
  }
  private gain(kind: 'seeds' | 'gold' | 'cg', v: number) {
    if (this.overtime > 0) this.ot[kind] += v * this.rewardMult();
    else this.base[kind] += v;
  }
  private rewardMult() {
    const m = 1 + OVERTIME.rewardStep * this.overtime;
    // v4.4 케인스(자원 파밍): 오버타임 보상 +25%
    return this.overtime > 0 && this.inSquad('keynes') ? m * (1 + ROLE_EFFECTS.keynesOvertime) : m;
  }

  /** v4.3 합류 스팟 · 조각 상자: 항상 조각 +1 (교체해도 중복 지급 없음) */
  private fieldJoin(pid: string, caption: string) {
    this.gainFrag(pid, 1);
    const name = PROSPECTOR_MAP[pid]?.name_ko ?? pid;
    const frags = this.totalFrags(pid);
    this.fragText(pid, 1);
    const w = this.weapons.find((x) => x.pid === pid);
    if (w) {
      // (1) 이미 탑승 중 → 모달 없음 · 이번 런 스킬 위력 +25%
      w.dmgMult *= 1.25;
      sfx.join();
      this.fx.push({ kind: 'text', x: this.player.x, y: this.player.y - 52, text: `${name} 스킬 위력 +25%`, color: '#FFD54F', size: 13, life: 1.1, max: 1.1 });
      this.setBanner(`✦ ${name} 스킬 위력 +25%`, `이미 탑승 중 · 조각 +1 (보유 ${frags})`, '#D7B4FF');
      this.emitHud();
      return;
    }
    if (this.squadCount() < this.seatCap) {
      // (2) 빈 좌석 → 즉시 탑승
      this.addMember(pid, true);
      this.joins.push(pid);
      sfx.join();
      this.cb.onCutin(pid, `${caption} · ${name} 합류!`);
      this.setBanner(`✦ ${name} 탑승`, `조각 +1 (${Math.min(frags, FRAGMENTS.complete)}/${FRAGMENTS.complete}${frags > FRAGMENTS.complete ? ` · 초과 ${frags - FRAGMENTS.complete}` : ''}) · 탑승 ${this.squadCount()}/${this.seatCap}석`, '#D7B4FF');
      this.emitHud();
      return;
    }
    // (3) 만석 → 런 일시정지 후 위인 교체 모달
    sfx.chest();
    const members = this.weapons.filter((x) => x.slot >= 0).sort((x, y) => x.slot - y.slot)
      .map((x) => ({ pid: x.pid, name: PROSPECTOR_MAP[x.pid]?.name_ko ?? x.pid, joined: x.joined, stage: x.stage, leader: x.slot === 0 }));
    this.swapReq = { pid, name, frags, caption, cap: this.seatCap, members };
  }
  private removeMember(pid: string) {
    this.weapons = this.weapons.filter((w) => w.pid !== pid);
    this.weapons.filter((w) => w.slot >= 0).sort((a, b) => a.slot - b.slot).forEach((w, i) => { w.slot = i; });
  }
  /** v4.3 교체 모달 결정: replacePid = 내릴 위인 (null = 현재 스쿼드 유지 · 조각만 수령) */
  resolveSwap(replacePid: string | null) {
    const req = this.swapReq;
    if (!req) return;
    this.swapReq = null;
    if (replacePid && this.inSquad(replacePid) && !this.inSquad(req.pid)) {
      const outName = PROSPECTOR_MAP[replacePid]?.name_ko ?? replacePid;
      this.removeMember(replacePid);
      this.swaps += 1;
      this.addMember(req.pid, true);
      this.joins.push(req.pid);
      sfx.join();
      this.cb.onCutin(req.pid, `${req.caption} · ${req.name} 교체 탑승!`);
      this.setBanner(`✦ ${req.name} 교체 탑승`, `${outName} 하차 · ${req.name} 조각 +1`, '#D7B4FF');
    } else {
      this.setBanner(`✦ ${req.name} 조각 +1`, '현재 스쿼드 유지 · 조각만 수령', '#D7B4FF');
    }
    this.paused = false;
    this.last = performance.now();
    this.emitHud();
  }
  get pendingSwap() { return this.swapReq; }

  // ───────── awaken ─────────
  chooseCard(card: AwakenCard) {
    if (card.kind === 'weapon' && card.pid) {
      const w = this.weapons.find((x) => x.pid === card.pid);
      if (w) {
        w.stage += 1;
        if (card.stat === 'power') w.dmgMult *= 1.35;
        if (card.stat === 'proj') w.extra += 1;
        if (card.stat === 'cd') w.cdMult *= 0.8;
        if (card.stat === 'area') w.areaMult *= 1.25;
      }
    } else if (card.kind === 'basic') {
      if (card.basic === 'magnet') this.player.magnetMult *= 1.4;
      if (card.basic === 'speed') this.player.speedMult *= 1.15;
      if (card.basic === 'heal') this.player.hp = this.player.maxHp;
    } else if (card.kind === 'transcend' && card.synergy) {
      this.transcended.add(card.synergy);
      this.transcends += 1;
      for (const w of this.relatedWeapons(card.synergy)) w.transcended = true;
      this.shake = 14;
      this.flashScreen = 0.5;
      this.dimNow = false;
      this.waves.push({ x: this.player.x, y: this.player.y, r: 10, maxR: 900, speed: 1100, dmg: 60 * this.enemyHpMult(), kb: 380, hit: new Set(), color: '#FFD54F', width: 26, dim: false });
      sfx.transcend();
      const pid = card.pid ?? this.weapons.find((w) => w.slot === 0)?.pid;
      const syn = SYNERGIES.find((s) => s.id === card.synergy);
      if (pid) this.cb.onCutin(pid, `초월 각성 · ${syn?.name ?? ''}`);
    }
    this.paused = false;
    this.last = performance.now();
    this.emitHud();
  }

  private squadSynergies(): SynergyId[] {
    const members = this.weapons.filter((w) => w.slot >= 0).map((w) => PROSPECTOR_MAP[w.pid]).filter(Boolean);
    const out: SynergyId[] = [];
    for (const s of SYNERGIES) {
      const n = members.filter((m) => m.tags.some((t) => SYN_TAGS[s.id].includes(t))).length;
      if (n >= 2) out.push(s.id);
    }
    return out;
  }
  private relatedWeapons(syn: SynergyId) {
    const tags = SYN_TAGS[syn];
    return this.weapons.filter((w) => PROSPECTOR_MAP[w.pid]?.tags.some((t) => tags.includes(t)));
  }

  private makeCards(): AwakenCard[] {
    const pool: AwakenCard[] = [];
    for (const w of this.weapons) {
      const stats: AwakenCard['stat'][] = ['power', 'cd', 'area'];
      if (w.def.baseCount + w.extra < w.def.maxCount) stats.push('proj', 'proj');
      const stat = stats[Math.floor(Math.random() * stats.length)]!;
      const who = w.pid === 'vehicle' ? `${this.vehicle.icon} ${this.vehicle.name}` : PROSPECTOR_MAP[w.pid]?.name_ko ?? '';
      pool.push({ key: `w-${w.pid}`, kind: 'weapon', pid: w.pid, stat, title: `${w.def.name}`, desc: `${who} · ${STAT_LABEL[stat]}`, nextStage: w.stage + 1 });
    }
    pool.push({ key: 'c-magnet', kind: 'basic', basic: 'magnet', title: '뿌리 그물', desc: '자석 흡수 반경 +40%' });
    pool.push({ key: 'c-speed', kind: 'basic', basic: 'speed', title: '바람길', desc: '이동속도 +15%' });
    if (this.player.hp < this.player.maxHp) pool.push({ key: 'c-heal', kind: 'basic', basic: 'heal', title: '단비', desc: '최대 내구도까지 회복' });

    const trans: AwakenCard[] = [];
    for (const syn of this.squadSynergies()) {
      if (this.transcended.has(syn)) continue;
      const rel = this.relatedWeapons(syn).filter((w) => w.stage >= 3);
      if (rel.length === 0) continue;
      const s = SYNERGIES.find((x) => x.id === syn)!;
      trans.push({ key: `t-${syn}`, kind: 'transcend', synergy: syn, pid: rel[0].pid, title: `초월 각성 · ${s.name}`, desc: `${rel.map((w) => w.def.name).join(' · ')} 위력 ×2 · 범위 ×1.5 · 쿨타임 -30%` });
    }
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return [...trans.slice(0, 1), ...pool].slice(0, 3);
  }

  // ───────── 오버타임 분기 ─────────
  continueOvertime() {
    this.overtime += 1;
    this.nextCheckpoint += OVERTIME.segment;
    this.paused = false;
    this.last = performance.now();
    this.shake = 8;
    sfx.boss();
    this.setBanner(`오버타임 ${this.overtime}회차 · 보상 ×${this.rewardMult().toFixed(1)}`, `적 스펙 급증 — 사망 시 오버타임 추가분 ${Math.round(OVERTIME.deathKeepOvertime * 100)}%만 수령`, '#FF9F0A');
    this.emitHud();
  }
  /** v4.5 HUD ⏸ 일시정지 메뉴 */
  setUserPaused(v: boolean) {
    if (this.ended || this.ending >= 0) return;
    this.paused = v;
    this.joy.active = false;
    this.keys.clear();
    if (!v) this.last = performance.now();
  }
  safeReturn() {
    this.paused = false;
    this.last = performance.now();
    this.beginEnd(true, 0.9);
  }

  // ───────── 덩굴 훅 ─────────
  hook() {
    if (this.paused || this.ended || this.ending >= 0 || this.hookCd > 0) return;
    const p = this.player;
    sfx.ensure();
    // 1) 상자 낚아채기 (강 너머 · 막다른 길)
    let best: Chest | null = null, bd: number = HOOK.chestRange;
    for (const c of this.chests) {
      if (c.opened || c.pulling) continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bd) { bd = d; best = c; }
    }
    if (best) {
      best.pulling = true;
      this.hookCd = HOOK.cooldown; this.hooks += 1;
      sfx.hook();
      this.setBanner('덩굴 훅!', best.kind === 'fragment' ? '위인 조각 상자 낚아채기' : '황금 양분 상자 낚아채기', '#B7E07A');
      return;
    }
    // 2) 원거리 적 끌어오기 + 1초 기절 — 포자 기생체(원거리형) 최우선, 구조물 제외
    let tgt: Enemy | null = null; bd = HOOK.enemyRange;
    let best2 = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.kind === 'dump') continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d <= 70 || d >= bd) continue;
      const score = d - (e.kind === 'spore' ? 10000 : 0);
      if (score < best2) { best2 = score; tgt = e; }
    }
    this.hookCd = HOOK.cooldown; this.hooks += 1;
    sfx.hook();
    if (tgt) {
      this.fx.push({ kind: 'vine', x1: p.x, y1: p.y, x2: tgt.x, y2: tgt.y, life: 0.3, max: 0.3 });
      if (!isBossKind(tgt.kind)) tgt.hooked = 0.22;
      if (tgt.kind === 'spore') this.fx.push({ kind: 'text', x: tgt.x, y: tgt.y - 20, text: '포자 기생체 포획!', color: '#FFB74D', size: 12, life: 0.8, max: 0.8 });
      tgt.stunT = HOOK.stun;
      this.dimNow = false;
      this.damage(tgt, 10 * this.atkMult * (1 + this.awakenCount * 0.1), p.x, p.y, 0);
    } else {
      this.hookCd = 1;
      this.fx.push({ kind: 'vine', x1: p.x, y1: p.y, x2: p.x + p.dirX * 160, y2: p.y + p.dirY * 160, life: 0.25, max: 0.25 });
    }
  }

  // ───────── 디버그 ─────────
  debugSpawnBoss() {
    if (this.boss && !this.boss.dead) return;
    const p = this.player;
    const kind = this.debugBossFlip ? 'firecore' : bossKindOf(sectorRow(this.curSector));
    this.debugBossFlip = !this.debugBossFlip;
    this.boss = this.spawnEnemy(kind, p.x + 220, p.y - 160, this.curSector);
    this.bossSpawnedFor.add(this.curSector);
    this.shake = 12;
    sfx.boss();
    this.setBanner(`⚠ ${THREATS[kind].name} 출현 (테스트)`, `구획 ${this.curSector} · ${THREATS[kind].behavior}`, '#FF7043');
  }
  private debugBossFlip = false;
  /** 디버그: 현재 구획에 위협요소 6종 1체씩 소환 */
  /** v4.3 테스트: 탑승 밖 위인 1명이 합류 스팟에 도달한 것처럼 처리 (만석이면 교체 모달) */
  debugJoin(pid?: string) {
    const out = PROSPECTORS.filter((p) => WEAPONS[p.id] && !this.inSquad(p.id));
    const id = pid ?? out[Math.floor(Math.random() * out.length)]?.id;
    if (id) this.fieldJoin(id, '테스트 합류');
  }
  /** v4.4 테스트: 가장 가까운 고목 성소 옆으로 이동 + 일반 몹·보스 접근 유도 */
  debugSanctuary() {
    const p = this.player;
    const sc = this.sancs.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    if (!sc) { this.setBanner('이 체급 맵에 성소 없음', '정화 구획에 T10 고목을 심으면 성소가 생깁니다', '#FFE082'); return false; }
    p.x = sc.x; p.y = sc.y;
    this.flowAcc = 1;
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; this.spawnEnemy('pest', sc.x + Math.cos(a) * (sc.r + 90), sc.y + Math.sin(a) * (sc.r + 90), this.sectorAt(sc.x, sc.y)); }
    this.setBanner('성소 테스트 · 구획 ' + sc.idx, '해충 10체 배치 — 경계에 닿으면 소멸(드롭·킬수 0)', '#FFE082');
    return true;
  }
  /** v4.5 테스트: 가장 가까운 성소 불 1개만 남기기 */
  debugSanctuaryFires() {
    const p = this.player;
    const sc = this.sancs.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    if (!sc) return false;
    sc.fires = Math.min(sc.fires, 1); sc.cd = 0;
    this.setBanner('성소 불 1개 남김', '다음 진입 후 이탈 시 30초 비활성', '#B0BEC5');
    return true;
  }
  /** v4.3 테스트: 수호목 충격파 즉시 */
  debugShock() { if (this.forest.trees > 0) this.shockTimer = 0; }
  debugSpawnThreats() {
    const p = this.player;
    (['pest', 'sludge', 'spore', 'drone', 'dump', 'ember'] as MobKind[]).forEach((k, i) => {
      const a = (i / 6) * TAU;
      let x = p.x + Math.cos(a) * 200, y = p.y + Math.sin(a) * 200;
      if (!this.free(x, y, 14, k === 'drone' ? 'air' : 'ground')) { x = p.x + Math.cos(a) * 90; y = p.y + Math.sin(a) * 90; }
      this.spawnEnemy(k, x, y, this.curSector);
    });
    this.setBanner('위협요소 6종 소환 (테스트)', '해충 · 슬러지 · 포자 · 드론 · 폐기물 · 불씨', '#FFB74D');
  }

  // ───────── 월드 · 관문 ─────────
  private rowOpen(r: number) { return r === 0 || this.cleared.has(r * MAP.cols); }
  private buildGates() {
    const G0 = 10, GW = MAP.gateWidth;
    const mk = (a: number, b: number, vertical: boolean) => {
      if (this.cleared.has(a) && this.cleared.has(b)) return;
      const ca = sectorCol(a), ra = sectorRow(a);
      const tiles: number[] = [];
      let x: number, y: number;
      if (vertical) {
        for (let k = 0; k < GW; k++) { const tx = ca * S + G0 + k; tiles.push((ra * S + S - 1) * this.W + tx, ((ra + 1) * S) * this.W + tx); }
        x = (ca * S + G0 + GW / 2) * TS; y = (ra + 1) * SPX;
      } else {
        for (let k = 0; k < GW; k++) { const ty = ra * S + G0 + k; tiles.push(ty * this.W + ca * S + S - 1, ty * this.W + (ca + 1) * S); }
        x = (ca + 1) * SPX; y = (ra * S + G0 + GW / 2) * TS;
      }
      for (const ti of tiles) this.tiles[ti] = T.GATE;
      const sc = sectorScale(this.cls, Math.max(a, b));
      const hp = SECTOR_RULES.barricadeHp * durabilityScale(this.cls, Math.max(a, b)) * this.phaseCfg.hpMult;
      const sealed = vertical && !this.rowOpen(sectorRow(b));
      this.gates.push({
        id: this.nextId++, kind: 'gate', x, y, r: 56, hp, maxHp: hp, speed: 0, dmg: 0, bio: 0, flash: 0, kbx: 0, kby: 0,
        slowT: 0, slowAmt: 0, stunT: 0, hooked: 0, dashT: 0, dashCd: 0, dvx: 0, dvy: 0, hitAt: {}, dead: false, wob: 0, flying: false, sector: Math.max(a, b),
        shotCd: 0, summonCd: 0, tele: null, hx: x, hy: y,
        gate: { a, b, tiles, sealed, vertical, lastHit: -99, alarms: 0, touched: false },
      });
    };
    for (let r = 0; r < MAP.rows; r++) for (let c = 0; c < MAP.cols; c++) {
      const a = sectorIdx(c, r);
      if (c < MAP.cols - 1) mk(a, sectorIdx(c + 1, r), false);
      if (r < MAP.rows - 1) mk(a, sectorIdx(c, r + 1), true);
    }
  }
  private openGate(g: Enemy, broken: boolean) {
    if (!g.gate) return;
    g.dead = true;
    for (const ti of g.gate.tiles) this.tiles[ti] = T.GROUND;
    if (broken) {
      this.gatesBroken += 1;
      if (this.firstGateAt === null) this.firstGateAt = this.t;
      if (this.lastGate === g) this.lastGate = null;
      this.burst(g.x, g.y, '#A1887F', 26);
      this.shake = Math.max(this.shake, 9);
      sfx.gate();
      this.fx.push({ kind: 'text', x: g.x, y: g.y - 30, text: '관문 돌파!', color: '#FFD54F', size: 18, life: 1.1, max: 1.1 });
      const rm = sectorRewardMult(this.cls, g.gate.b);
      for (let i = 0; i < 8; i++) this.drop('gold', g.x, g.y, 2 * rm);
      for (let i = 0; i < 2; i++) this.drop('seed', g.x, g.y, 1);
    }
    this.flowAcc = 1;
  }

  private sectorAt(x: number, y: number) {
    const c = Math.max(0, Math.min(MAP.cols - 1, Math.floor(x / SPX)));
    const r = Math.max(0, Math.min(MAP.rows - 1, Math.floor(y / SPX)));
    return sectorIdx(c, r);
  }
  private purgeNeed() { return SECTOR_RULES.purgeKills + (this.cls - 1) * SECTOR_RULES.purgeKillsPerClass; }
  private bossName(idx: number) { return THREATS[bossKindOf(sectorRow(idx))].name; }

  /** 관문 장벽 복구 (3초 무타격 → 초당 2%) */
  private updateGates(dt: number) {
    for (const g of this.gates) {
      if (g.dead || !g.gate || g.hp >= g.maxHp) continue;
      if (this.t - g.gate.lastHit >= SECTOR_RULES.gateRegenDelay) {
        g.hp = Math.min(g.maxHp, g.hp + g.maxHp * SECTOR_RULES.gateRegenPct * dt);
        // 경보 단계도 복구 수준에 맞춰 재무장
        while (g.gate.alarms > 0 && g.hp / g.maxHp > SECTOR_RULES.gateAlarms[g.gate.alarms - 1] + 0.05) g.gate.alarms -= 1;
      }
    }
  }
  /** 관문 경보 증원 웨이브 (70% / 35%) */
  private gateAlarm(g: Enemy) {
    if (!g.gate) return;
    this.alarms += 1;
    sfx.alarm();
    this.shake = Math.max(this.shake, 6);
    const pct = Math.round(SECTOR_RULES.gateAlarms[g.gate.alarms - 1] * 100);
    this.setBanner(`⚠ 관문 경보 · 내구도 ${pct}%`, '주변에서 위협요소 증원 웨이브!', '#FF9F0A');
    this.fx.push({ kind: 'ring', x: g.x, y: g.y, r: 160, color: '#FF9F0A', life: 0.6, max: 0.6 });
    const p = this.player;
    const sec = this.curSector;
    if (this.enemies.length >= SURVIVOR.maxEnemies) return;
    const stage = g.gate.alarms; // 1 or 2
    const elites: MobKind[] = this.cls >= 2 ? ['sludge', 'spore', 'ember', 'drone'] : ['sludge', 'spore', 'sludge', 'ember'];
    const nP = SECTOR_RULES.alarmPests + (stage - 1) * 6, nE = SECTOR_RULES.alarmElites + (stage - 1) * 2;
    for (let i = 0; i < nP + nE; i++) {
      const k: MobKind = i < nP ? 'pest' : elites[i % elites.length];
      const air = k === 'drone';
      // 관문 주변 + 플레이어 측면에서 쏟아짐
      for (let tries = 0; tries < 6; tries++) {
        const a = Math.random() * TAU, d = rand(150, 300);
        const ox = (i % 2 ? g.x : p.x) + Math.cos(a) * d, oy = (i % 2 ? g.y : p.y) + Math.sin(a) * d;
        if (Math.hypot(ox - p.x, oy - p.y) < 120) continue;
        if (!air && (!this.free(ox, oy, 8, 'ground') || this.flowAt(Math.floor(ox / TS), Math.floor(oy / TS)) < 0)) continue;
        this.spawnEnemy(k, ox, oy, sec);
        break;
      }
    }
  }

  private enterSector(idx: number, first = false) {
    this.curSector = idx;
    const fresh = !this.visited.has(idx);
    this.visited.add(idx);
    const m = this.meta[idx - 1];
    if (fresh && !first) this.setBanner(`구획 ${idx}${this.cleared.has(idx) ? ' · 정화됨' : ''}`, m.features.join(' · '), '#E8F5E9');
    if (first) this.setBanner(`${CLASSES[this.cls].name} · 구획 ${idx}`, m.features.join(' · '), '#E8F5E9');
    // P2 포자 둔화 지대: 구획 안 길목(좁은 통로·오솔길)에 군락 배치
    this.placePads(idx);
    // 관문 보스
    if (m.boss && !this.cleared.has(idx) && !this.bossSpawnedFor.has(idx) && !(this.boss && !this.boss.dead)) {
      this.bossSpawnedFor.add(idx);
      const cx = (sectorCol(idx) * S + 12) * TS, cy = (sectorRow(idx) * S + 12) * TS;
      const dx = cx - this.player.x, dy = cy - this.player.y, d = Math.hypot(dx, dy) || 1;
      const kind = bossKindOf(sectorRow(idx));
      this.boss = this.spawnEnemy(kind, cx + (dx / d) * 120, cy + (dy / d) * 120, idx);
      this.shake = 12;
      sfx.boss();
      this.setBanner(`⚠ 관문 보스 · ${THREATS[kind].name}`, `${THREATS[kind].behavior} · 격파 시 ${sectorRow(idx) + 2 <= MAP.rows ? `${sectorRow(idx) + 2}행 구역 개방 · ` : ''}대량 위인 조각`, '#FF7043');
    }
    // 무단 폐기물 더미 (구조물형) — 미정화 구획 진입 시 배치
    if (m.dump && !this.cleared.has(idx) && !this.dumpsSpawned.has(idx)) {
      this.dumpsSpawned.add(idx);
      this.spawnEnemy('dump', m.dump.tx * TS, m.dump.ty * TS, idx);
    }
  }

  /** v4.3 P2 군락: 구획 안 병목(주변 장애물 밀도 중간 · 오솔길 위)을 점수화해 배치 */
  private placePads(idx: number) {
    this.pads = [];
    const n = this.forest.pads;
    if (n <= 0) return;
    const p = this.player, W = this.W;
    const x0 = sectorCol(idx) * S, y0 = sectorRow(idx) * S;
    const cands: { x: number; y: number; sc: number }[] = [];
    for (let ty = y0 + 3; ty < y0 + S - 3; ty += 2) {
      for (let tx = x0 + 3; tx < x0 + S - 3; tx += 2) {
        const t0 = this.tiles[ty * W + tx];
        if (t0 !== T.GROUND && t0 !== T.SHALLOW) continue;
        let blk = 0;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const t = this.tiles[(ty + dy) * W + tx + dx];
          if (t === T.WALL || t === T.CLIFF || t === T.CAMP || t === T.WATER || t === T.GATE) blk++;
        }
        if (blk < 9 || blk > 30) continue;
        const x = tx * TS + TS / 2, y = ty * TS + TS / 2;
        const d = Math.hypot(x - p.x, y - p.y);
        if (d < 90) continue;
        cands.push({ x, y, sc: blk + (this.paths[ty * W + tx] ? 10 : 0) - d / 90 });
      }
    }
    cands.sort((a, b) => b.sc - a.sc);
    const pick: { x: number; y: number }[] = [];
    for (const c of cands) {
      if (pick.length >= n) break;
      if (pick.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < 260)) continue;
      pick.push(c);
    }
    // 병목이 부족하면 플레이어 주변 보충
    for (let i = 0; pick.length < n && i < 24; i++) {
      const a = (i / 8) * TAU + 0.6, rr = 160 - Math.floor(i / 8) * 40;
      const x = p.x + Math.cos(a) * rr, y = p.y + Math.sin(a) * rr;
      if (!this.blocked(this.tileAt(x, y), 'ground') && !pick.some((q) => Math.hypot(q.x - x, q.y - y) < 120)) pick.push({ x, y });
    }
    pick.forEach((q, i) => {
      const art = phasePlant('P2', i * 4 + idx);
      if (art) this.plantImg(art);
      this.pads.push({ x: q.x, y: q.y, r: SURVIVOR.forest.padRadius, art, pulse: rand(0.5, SURVIVOR.forest.padPulse) });
    });
  }

  private clearSector(idx: number, byBoss: boolean) {
    if (this.cleared.has(idx)) return;
    this.cleared.add(idx);
    this.newlyCleared.push(idx);
    const p = this.player;
    const rm = sectorRewardMult(this.cls, idx);
    for (let i = 0; i < SECTOR_RULES.purgeSeeds; i++) this.drop('seed', p.x, p.y, 1);
    for (let i = 0; i < SECTOR_RULES.purgeGold; i++) this.drop('gold', p.x, p.y, 2 * rm);
    // P1 이끼 카펫: 정화된 땅
    if (this.forest.p1) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; this.addWet(p.x + Math.cos(a) * 110, p.y + Math.sin(a) * 110, 56, false, true); }
    this.flashScreen = 0.3;
    sfx.win();
    if (!byBoss) this.setBanner(`구획 ${idx} 정화 완료!`, '청사진 기록 · 인접 정화 구획 관문 개방', '#4CD964');
    // 양쪽 모두 정화된 관문 자동 개방
    for (const g of this.gates) {
      if (g.dead || !g.gate) continue;
      if ((g.gate.a === idx || g.gate.b === idx) && this.cleared.has(g.gate.a) && this.cleared.has(g.gate.b)) this.openGate(g, false);
    }
    if (byBoss) {
      const nextRow = sectorRow(idx) + 1;
      for (const g of this.gates) if (g.gate?.sealed && sectorRow(g.gate.b) === nextRow) g.gate.sealed = false;
      if (idx === MAP.cols * MAP.rows) this.classUnlock = true;
      this.setBanner(`관문 보스 격파 · 구획 ${idx}`, this.classUnlock ? '다음 체급 해금!' : nextRow < MAP.rows ? `${nextRow + 1}행 구역 개방` : '', '#FFD54F');
    }
  }

  // ───────── 지형 ─────────
  private tileAt(x: number, y: number) {
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
    if (tx < 0 || ty < 0 || tx >= this.W || ty >= this.W) return T.WALL;
    return this.tiles[ty * this.W + tx];
  }
  private blocked(tile: number, mode: MoveMode | 'ground' | 'air') {
    if (mode === 'air') return false;
    if (tile === T.WALL || tile === T.CAMP || tile === T.GATE) return true;
    if (tile === T.CLIFF) return !(mode === 'fly' || mode === 'atv' || mode === 'amphi');
    return false;
  }
  private free(x: number, y: number, r: number, mode: MoveMode | 'ground' | 'air') {
    if (mode === 'air') return x > 0 && y > 0 && x < this.worldPx && y < this.worldPx;
    const k = r * 0.75;
    return !this.blocked(this.tileAt(x, y), mode)
      && !this.blocked(this.tileAt(x - k, y - k), mode) && !this.blocked(this.tileAt(x + k, y - k), mode)
      && !this.blocked(this.tileAt(x - k, y + k), mode) && !this.blocked(this.tileAt(x + k, y + k), mode)
      && !this.blocked(this.tileAt(x - r, y), mode) && !this.blocked(this.tileAt(x + r, y), mode)
      && !this.blocked(this.tileAt(x, y - r), mode) && !this.blocked(this.tileAt(x, y + r), mode);
  }
  private moveBy(o: { x: number; y: number }, dx: number, dy: number, r: number, mode: MoveMode | 'ground' | 'air') {
    if (this.free(o.x + dx, o.y, r, mode)) o.x += dx;
    if (this.free(o.x, o.y + dy, r, mode)) o.y += dy;
  }

  /** 지상 적 길찾기: 플레이어 기준 BFS flow-field (72×72 타일 창) */
  private buildFlow() {
    const ptx = Math.floor(this.player.x / TS), pty = Math.floor(this.player.y / TS);
    this.fx0 = Math.max(0, Math.min(this.W - FW, ptx - FW / 2));
    this.fy0 = Math.max(0, Math.min(this.W - FW, pty - FW / 2));
    const dist = this.flow; dist.fill(-1);
    const q = this.flowQ;
    const sx = ptx - this.fx0, sy = pty - this.fy0;
    if (sx < 0 || sy < 0 || sx >= FW || sy >= FW) return;
    let h = 0, tl = 0;
    dist[sy * FW + sx] = 0; q[tl++] = sy * FW + sx;
    while (h < tl) {
      const cur = q[h++];
      const cx = cur % FW, cy = (cur / FW) | 0;
      const nd = dist[cur] + 1;
      for (let k = 0; k < 4; k++) {
        const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= FW || ny >= FW) continue;
        const ni = ny * FW + nx;
        if (dist[ni] >= 0) continue;
        if (this.blocked(this.tiles[(ny + this.fy0) * this.W + nx + this.fx0], 'ground')) continue;
        dist[ni] = nd; q[tl++] = ni;
      }
    }
  }
  private flowAt(tx: number, ty: number) {
    const lx = tx - this.fx0, ly = ty - this.fy0;
    if (lx < 0 || ly < 0 || lx >= FW || ly >= FW) return -1;
    return this.flow[ly * FW + lx];
  }
  private flowDir(e: Enemy): { x: number; y: number } | null {
    const tx = Math.floor(e.x / TS), ty = Math.floor(e.y / TS);
    const d0 = this.flowAt(tx, ty);
    if (d0 <= 1) return null;
    let best = d0, bx = 0, by = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const d = this.flowAt(tx + dx, ty + dy);
      if (d < 0 || d >= best) continue;
      if (dx && dy && (this.flowAt(tx + dx, ty) < 0 || this.flowAt(tx, ty + dy) < 0)) continue;
      best = d; bx = dx; by = dy;
    }
    if (best === d0) return null;
    const gx = (tx + bx + 0.5) * TS - e.x, gy = (ty + by + 0.5) * TS - e.y, m = Math.hypot(gx, gy) || 1;
    return { x: gx / m, y: gy / m };
  }

  // ───────── update ─────────
  private bioNeed() { return SURVIVOR.bioNeedBase + SURVIVOR.bioNeedStep * this.awakenCount; }
  private enemyHpMult() { return this.phaseCfg.hpMult * durabilityScale(this.cls, this.curSector) * (1 + OVERTIME.hpStep * this.overtime); }

  private update(dt: number) {
    if (this.ending < 0) { this.t += dt; if (!this.peace) this.clock += dt; }
    this.shake = Math.max(0, this.shake - dt * 30);
    this.flashScreen = Math.max(0, this.flashScreen - dt);
    this.player.inv = Math.max(0, this.player.inv - dt);
    this.turretBuff = Math.max(0, this.turretBuff - dt);
    this.hookCd = Math.max(0, this.hookCd - dt);
    this.player.overheat = Math.max(0, this.player.overheat - dt);
    this.startPulse = Math.max(0, this.startPulse - dt);
    if (this.banner) { this.banner.life -= dt; if (this.banner.life <= 0) this.banner = null; }

    // 타깃 목록: 적 + 근처 관문 바리케이드
    const p = this.player;
    this.targets = this.enemies.slice();
    for (const g of this.gates) if (!g.dead && !g.gate!.sealed && Math.abs(g.x - p.x) < 520 && Math.abs(g.y - p.y) < 520) this.targets.push(g);

    this.flowAcc += dt;
    if (this.flowAcc >= 0.2) { this.flowAcc = 0; this.buildFlow(); }

    if (this.ending < 0) this.spawn(dt);
    this.movePlayer(dt);
    const sec = this.sectorAt(p.x, p.y);
    if (sec !== this.curSector) this.enterSector(sec);
    this.updateSanctuary(dt);
    if (this.ending < 0) {
      // v4.4 성소 안: 플레이어·스쿼드·숲 자동 공격 정지 (평화 · 중립)
      if (!this.peace) this.updateWeapons(dt);
      this.updateForest(dt);
      this.updateWets(dt);
      this.updateWorldObjects(dt);
      this.updateGates(dt);
    }
    this.updateEnemies(dt);
    this.updateEShots(dt);
    this.updatePools(dt);
    this.updateProjectiles(dt);
    this.updateStrikes(dt);
    this.updateWaves(dt);
    this.updateZones(dt);
    this.updateLoot(dt);
    this.flushFly();
    this.updateFx(dt);

    this.enemies = this.enemies.filter((e) => !e.dead);
    this.projs = this.projs.filter((q) => !q.dead);
    this.eshots = this.eshots.filter((q) => !q.dead);
    this.pickups = this.pickups.filter((q) => !q.dead);

    this.bandAcc += dt;
    if (this.bandAcc >= 0.5) { this.bandAcc = 0; this.updateBands(); }

    if (this.ending < 0) {
      if (p.hp <= 0) { this.beginEnd(false, 1.0); }
      else if (this.swapReq) {
        // v4.3 만석 → 위인 교체 모달 (런 일시정지)
        if (!this.cb.onSwap) { this.resolveSwap(null); }
        else {
          this.paused = true;
          this.joy.active = false;
          this.keys.clear();
          this.emitHud();
          this.cb.onSwap(this.swapReq);
          return;
        }
      } else if (this.clock >= this.nextCheckpoint) {
        // 60초(이후 30초 단위) 분기 모달
        this.paused = true;
        this.joy.active = false;
        this.keys.clear();
        sfx.awaken();
        this.emitHud();
        this.cb.onCheckpoint({ overtime: this.overtime, nextMult: 1 + OVERTIME.rewardStep * (this.overtime + 1), base: this.base, ot: this.ot });
        return;
      } else if (this.bio >= this.bioNeed()) {
        this.bio -= this.bioNeed();
        this.awakenCount += 1;
        this.paused = true;
        this.joy.active = false;
        sfx.awaken();
        this.cb.onAwaken(this.makeCards());
      }
    } else {
      this.ending -= dt;
      if (this.ending <= 0) this.finish();
    }

    this.hudAcc += dt;
    if (this.hudAcc >= 0.1) { this.hudAcc = 0; this.emitHud(); }
  }

  private liveDps() {
    let dps = 0;
    for (const w of this.weapons) {
      const per = w.def.kind === 'aura' ? 2 : this.wCount(w);
      const area = AREA_KINDS.has(w.def.kind) ? 1.6 : 1;
      dps += (this.wDmg(w) * per * area * (w.def.kind === 'shotgun' ? 0.6 : 1)) / this.wCd(w);
    }
    return dps * Math.sqrt(this.player.maxHp / 100);
  }
  private updateBands() {
    const dps = this.liveDps();
    const ot = (1 + OVERTIME.hpStep * this.overtime) * (1 + OVERTIME.spawnStep * this.overtime);
    this.band = bandOf(dps / (sectorThreat(this.cls, this.curSector, this.cfg.phase) * ot));
    const bs = this.boss && !this.boss.dead ? this.boss.sector : this.curSector;
    this.bossBand = bandOf(dps / (bossThreat(this.cls, bs, this.cfg.phase) * (1 + OVERTIME.hpStep * this.overtime)));
  }

  private victory = false;
  private beginEnd(victory: boolean, delay: number) {
    this.victory = victory;
    this.ending = delay;
    if (victory) {
      for (const q of this.pickups) q.attracted = true;
      for (const e of this.enemies) if (!e.dead) { this.burst(e.x, e.y, '#FFD54F', 6); e.dead = true; }
      this.flashScreen = 0.4;
      sfx.win();
    } else {
      this.shake = 10;
      sfx.lose();
    }
  }
  private finish() {
    if (this.ended) return;
    this.ended = true;
    if (this.victory) for (const q of this.pickups) if (!q.dead) this.collect(q);
    this.emitHud();
    const sumSeeds = this.base.seeds + this.ot.seeds;
    const sumGold = this.base.gold + this.ot.gold;
    this.cb.onEnd({
      safeReturn: this.victory, died: !this.victory, time: this.clock, overtime: this.overtime,
      kills: this.kills, base: this.base, ot: this.ot,
      cleared: this.newlyCleared, gateBossKills: this.gateBossKills, classUnlock: this.classUnlock, chestsOpened: this.chestsOpened,
      absorbed: this.gainedAbs, awakenings: this.awakenCount, transcends: this.transcends, hooks: this.hooks, joins: this.joins,
      killsBy: this.killsBy, gatesBroken: this.gatesBroken, firstGateAt: this.firstGateAt, alarms: this.alarms,
      gateLeft: this.gateLeftInfo(), endSector: this.curSector, swaps: this.swaps,
      forest: { ...this.rep, slowed: this.slowedIds.size, squadDmg: Math.round(this.rep.squadDmg), forestDmg: Math.round(this.rep.forestDmg), turretDmg: Math.round(this.rep.turretDmg), shockDmg: Math.round(this.rep.shockDmg), padDmg: Math.round(this.rep.padDmg), rainHeal: Math.round(this.rep.rainHeal), treeHeal: Math.round(this.rep.treeHeal) },
      victory: this.victory, bossKilled: this.gateBossKills.length > 0, seeds: sumSeeds, gold: sumGold,
    });
  }

  /** 마지막으로 타격했지만 못 깬 관문 (결과 모달 진단용) */
  private gateLeftInfo() {
    const g = this.lastGate;
    if (!g || g.dead || !g.gate) return null;
    return { a: g.gate.a, b: g.gate.b, hpPct: Math.max(1, Math.round((g.hp / g.maxHp) * 100)) };
  }

  private emitHud() {
    const m = this.meta[this.curSector - 1];
    const lg = this.lastGate && !this.lastGate.dead && this.lastGate.gate && Math.hypot(this.lastGate.x - this.player.x, this.lastGate.y - this.player.y) < 600 ? this.lastGate : null;
    const fragCount = Object.values(this.runFrags).reduce((a, b) => a + b, 0);
    this.cb.onHud({
      time: this.clock, hp: Math.max(0, this.player.hp), maxHp: this.player.maxHp, overheat: this.player.overheat,
      gate: lg ? { hpPct: lg.hp / lg.maxHp, regen: this.t - lg.gate!.lastHit >= SECTOR_RULES.gateRegenDelay && lg.hp < lg.maxHp } : null,
      bio: this.bio, bioNeed: this.bioNeed(), awaken: this.awakenCount,
      kills: this.kills, seeds: Math.floor(this.base.seeds + this.ot.seeds), gold: Math.round(this.base.gold + this.ot.gold), frags: fragCount,
      boss: this.boss && !this.boss.dead ? { name: THREATS[this.boss.kind as ThreatId].name, kind: this.boss.kind as ThreatId, hp: this.boss.hp, maxHp: this.boss.maxHp, band: this.bossBand } : null,
      weapons: this.weapons.map((w) => ({ pid: w.pid, name: w.def.name, stage: w.stage, transcended: w.transcended, slot: w.slot, joined: w.joined })),
      sector: { idx: this.curSector, kills: Math.floor(this.sectorKills[this.curSector] ?? 0), need: this.purgeNeed(), cleared: this.cleared.has(this.curSector), boss: m.boss, features: m.features },
      overtime: this.overtime, rewardMult: this.overtime > 0 ? this.rewardMult() : 1, nextCheckpoint: this.nextCheckpoint,
      hookCd: this.hookCd / HOOK.cooldown,
      band: this.band,
      squadCount: this.squadCount(),
      seatCap: this.seatCap,
      peace: this.peace ? (this.peace.owner ? `${this.peace.owner}의 공용 성소` : '내 고목 성소') : null,
      peaceFires: this.peace ? this.peace.fires : 0,
      timerPaused: !!this.peace && this.ending < 0,
      cfrMult: this.cfrMult.final,
    });
  }

  // ───────── spawning ─────────
  private spawn(dt: number) {
    const t = this.clock;
    const m = this.meta[this.curSector - 1];
    const cleared = this.cleared.has(this.curSector);
    const mult = this.phaseCfg.spawnMult * (1 + OVERTIME.spawnStep * this.overtime) * (cleared ? 0.45 : 1) * (m.boss && this.boss && !this.boss.dead ? 0.6 : 1);
    const c2 = this.cls >= 2, c3 = this.cls >= 3;
    // 지형 특성별 출몰 가중치 (도감 「출몰 구역」과 일치)
    const r = {
      pest: Math.min(3.4, 1.4 + t * 0.03) * (m.canyon ? 1.5 : 1),
      sludge: (t > 8 || c2 ? 0.35 + Math.min(0.5, t * 0.006) : 0) + (m.river || m.swamp || m.ponds > 0 ? 0.45 : 0),
      spore: (t > 15 || c2 ? 0.22 + Math.min(0.35, t * 0.004) : 0) + (m.cliff || m.rocks >= 5 ? 0.35 : 0),
      drone: (t > 34 || c2 ? 0.25 + Math.min(0.8, Math.max(0, t - 34) * 0.02) : 0) + (m.camp ? 1.1 : 0),
      ember: (t > 24 || c3 ? 0.3 : 0) + (m.fire ? 1.0 : 0),
    };
    (Object.keys(r) as (keyof typeof r)[]).forEach((k) => {
      this.spawnAcc[k] += r[k] * mult * dt;
      while (this.spawnAcc[k] >= 1) {
        this.spawnAcc[k] -= 1;
        if (this.enemies.length >= SURVIVOR.maxEnemies) continue;
        const pack = k === 'pest' ? (Math.random() < (m.canyon ? 0.45 : 0.25) ? randi(4, 6) : 1) : 1;
        const pt = this.spawnPoint(k === 'drone');
        if (!pt) continue;
        for (let i = 0; i < pack; i++) {
          const x = pt.x + rand(-20, 20), y = pt.y + rand(-20, 20);
          this.spawnEnemy(k, this.free(x, y, 8, k === 'drone' ? 'air' : 'ground') ? x : pt.x, this.free(x, y, 8, k === 'drone' ? 'air' : 'ground') ? y : pt.y, this.curSector);
        }
      }
    });
  }
  /** 현재 구획 내부 · 화면 밖 · 플레이어까지 도달 가능한 지점 */
  private spawnPoint(air: boolean) {
    const p = this.player;
    const sc = sectorCol(this.curSector), sr = sectorRow(this.curSector);
    const x0 = sc * SPX + TS, x1 = (sc + 1) * SPX - TS, y0 = sr * SPX + TS, y1 = (sr + 1) * SPX - TS;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * TAU;
      const d = rand(Math.min(this.w, this.h) * 0.55 + 40, Math.hypot(this.w, this.h) / 2 + 60);
      const x = Math.min(x1, Math.max(x0, p.x + Math.cos(a) * d));
      const y = Math.min(y1, Math.max(y0, p.y + Math.sin(a) * d));
      if (Math.hypot(x - p.x, y - p.y) < 170) continue;
      if (air) return { x, y };
      if (this.blocked(this.tileAt(x, y), 'ground')) continue;
      if (this.flowAt(Math.floor(x / TS), Math.floor(y / TS)) < 0) continue;
      return { x, y };
    }
    return null;
  }
  private spawnEnemy(kind: ThreatId, x: number, y: number, sector: number): Enemy {
    const sc = sectorScale(this.cls, sector);
    const otH = 1 + OVERTIME.hpStep * this.overtime, otD = 1 + OVERTIME.dmgStep * this.overtime;
    const hm = this.phaseCfg.hpMult * durabilityScale(this.cls, sector) * otH;
    const dm = this.phaseCfg.dmgMult * Math.sqrt(sc) * otD;
    const Sx = {
      pest: { r: 8, hp: 7, speed: rand(88, 112), dmg: 4, bio: 1 },
      sludge: { r: 13, hp: 30, speed: 46, dmg: 8, bio: 2 },
      spore: { r: 11, hp: 22, speed: 62, dmg: 6, bio: 3 },
      drone: { r: 13, hp: 40, speed: 104, dmg: 11, bio: 3 },
      dump: { r: 26, hp: 240, speed: 0, dmg: 0, bio: 8 },
      ember: { r: 10, hp: 18, speed: 72, dmg: 9, bio: 2 },
      logger: { r: 42, hp: SECTOR_RULES.gateBossHp, speed: 44, dmg: 22, bio: 20 },
      firecore: { r: 44, hp: SECTOR_RULES.gateBossHp * 0.9, speed: 38, dmg: 18, bio: 20 },
    }[kind];
    const e: Enemy = {
      id: this.nextId++, kind, x, y, r: Sx.r, hp: Sx.hp * hm, maxHp: Sx.hp * hm, speed: Sx.speed, dmg: Sx.dmg * dm, bio: Sx.bio,
      flash: 0, kbx: 0, kby: 0, slowT: 0, slowAmt: 0, stunT: 0, hooked: 0, dashT: 0, dashCd: rand(1, 2.5), dvx: 0, dvy: 0, hitAt: {}, dead: false,
      wob: Math.random() * TAU, flying: kind === 'drone', sector,
      shotCd: kind === 'dump' ? 1.5 : rand(1.2, 2.4), summonCd: rand(4, 6), tele: null,
      hx: x, hy: y,
    };
    this.enemies.push(e);
    return e;
  }

  // ───────── player ─────────
  private terrainSpeed(tile: number) {
    const mode = this.vMode;
    if (tile === T.WATER) return mode === 'boat' || mode === 'amphi' ? TERRAIN_SPEED.waterBoat : mode === 'fly' ? 1 : TERRAIN_SPEED.waterLand;
    if (tile === T.CLIFF) return mode === 'atv' ? TERRAIN_SPEED.atvCliff : mode === 'amphi' ? 0.8 : 1;
    return 1;
  }
  private movePlayer(dt: number) {
    let dx = 0, dy = 0;
    const k = this.keys;
    if (k.has('w') || k.has('arrowup')) dy -= 1;
    if (k.has('s') || k.has('arrowdown')) dy += 1;
    if (k.has('a') || k.has('arrowleft')) dx -= 1;
    if (k.has('d') || k.has('arrowright')) dx += 1;
    if (this.joy.active) {
      const jx = this.joy.x - this.joy.ox, jy = this.joy.y - this.joy.oy;
      const d = Math.hypot(jx, jy);
      if (d > 6) { const m = Math.min(1, d / 50); dx += (jx / d) * m; dy += (jy / d) * m; }
    }
    const mag = Math.hypot(dx, dy);
    const p = this.player;
    p.moving = mag > 0.05;
    const tile = this.tileAt(p.x, p.y);
    if (p.moving) {
      const nx = dx / Math.max(1, mag), ny = dy / Math.max(1, mag);
      const inPool = this.vMode !== 'fly' && this.pools.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < q.r);
      const sp = SURVIVOR.playerSpeed * this.vehicle.landSpeed * p.speedMult * this.terrainSpeed(tile) * (inPool ? 0.6 : 1);
      this.moveBy(p, nx * sp * dt, ny * sp * dt, p.r, this.vMode);
      p.dirX = dx / mag; p.dirY = dy / mag;
    }
    // 산불 지대 지속 피해 (비행 제외)
    if (tile === T.FIRE && this.vMode !== 'fly' && this.ending < 0) {
      p.hp -= 7 * Math.sqrt(sectorScale(this.cls, this.curSector)) * this.phaseCfg.dmgMult * dt;
      p.fireT += dt;
      if (p.fireT > 0.25) { p.fireT = 0; this.fx.push({ kind: 'particle', x: p.x + rand(-10, 10), y: p.y, vx: 0, vy: -50, color: '#FF7043', size: 3, life: 0.4, max: 0.4 }); }
    }
  }

  // ───────── 상자 · 합류 스팟 ─────────
  private updateWorldObjects(dt: number) {
    const p = this.player;
    for (const c of this.chests) {
      if (c.opened) continue;
      if (c.pulling) {
        const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy) || 1;
        const sp = Math.min(d, 900 * dt);
        c.x += (dx / d) * sp; c.y += (dy / d) * sp;
        if (d < 26) this.openChest(c);
      } else if (Math.abs(c.x - p.x) < 40 && Math.abs(c.y - p.y) < 40 && Math.hypot(c.x - p.x, c.y - p.y) < 30) this.openChest(c);
    }
    for (const s of this.spots) {
      if (s.used || Math.abs(s.x - p.x) > 40 || Math.abs(s.y - p.y) > 40) continue;
      if (Math.hypot(s.x - p.x, s.y - p.y) < 30) {
        s.used = true;
        const pid = this.pickJoinPid() ?? this.pickFragPid();
        this.burst(s.x, s.y, '#9BFFE0', 20);
        this.fieldJoin(pid, '필드 합류 스팟');
      }
    }
  }
  private openChest(c: Chest) {
    c.opened = true; c.pulling = false;
    this.chestsOpened.push(c.sector);
    this.burst(c.x, c.y, c.kind === 'golden' ? '#FFD54F' : '#9BFFE0', 30);
    this.flashScreen = 0.25;
    sfx.chest();
    const rm = sectorRewardMult(this.cls, c.sector);
    if (c.kind === 'fragment') {
      const pid = this.pickJoinPid() ?? this.pickFragPid();
      this.fieldJoin(pid, '위인 조각 상자');
    } else {
      this.bio += this.bioNeed();
      for (let i = 0; i < 15; i++) this.drop('gold', c.x, c.y, 2 * rm);
      for (let i = 0; i < 3; i++) this.drop('seed', c.x, c.y, 1);
      this.setBanner('황금 양분 상자!', '양분 충전 바 가득 · Gold 대량', '#FFD54F');
    }
  }

  // ───────── weapons ─────────
  private wDmg(w: WeaponInst) { return w.def.baseDmg * w.forgeDmg * w.fragMult * w.dmgMult * (w.transcended ? 2 : 1) * this.atkMult; }
  private wCd(w: WeaponInst) { return w.def.baseCd * w.forgeCd * w.cdMult * (w.transcended ? 0.7 : 1) * (this.player.overheat > 0 ? 1.6 : 1); }
  private wArea(w: WeaponInst) { return w.def.baseArea * w.areaMult * (w.transcended ? 1.5 : 1); }
  private wCount(w: WeaponInst) { return Math.min(w.def.maxCount, w.def.baseCount + w.extra); }
  private isDim(w: WeaponInst) { return w.slot >= 1; }

  private pasteurR = 0;
  private updateWeapons(dt: number) {
    const p = this.player;
    const pw = this.weapons.find((w) => w.pid === 'pasteur');
    this.pasteurR = pw ? this.wArea(pw) : 0;
    for (const w of this.weapons) {
      const k = w.def.kind;
      this.dimNow = this.isDim(w);
      if (k === 'aura') {
        const R = this.wArea(w);
        for (const e of this.targets) {
          if (e.dead) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) < R + e.r && (e.hitAt[`aura${w.slot}`] ?? 0) <= this.t) {
            e.hitAt[`aura${w.slot}`] = this.t + this.wCd(w);
            this.damage(e, this.wDmg(w), p.x, p.y, 40);
          }
        }
        continue;
      }
      if (k === 'orbit') {
        const n = this.wCount(w), R = this.wArea(w);
        for (let i = 0; i < n; i++) {
          const a = this.t * 4.2 + (i / n) * TAU;
          const ox = p.x + Math.cos(a) * R, oy = p.y + Math.sin(a) * R;
          for (const e of this.targets) {
            if (e.dead) continue;
            if (Math.hypot(e.x - ox, e.y - oy) < e.r + 9 && (e.hitAt.orb ?? 0) <= this.t) {
              e.hitAt.orb = this.t + this.wCd(w);
              this.damage(e, this.wDmg(w), ox, oy, 120);
            }
          }
        }
        continue;
      }
      w.timer -= dt;
      if (w.timer > 0) continue;
      const fired = this.fire(w);
      w.timer = fired ? this.wCd(w) : 0.2;
    }
    this.dimNow = false;
  }

  private nearest(x: number, y: number, maxD = 99999, exclude?: Set<number>): Enemy | null {
    let best: Enemy | null = null, bd = maxD;
    for (const e of this.targets) {
      if (e.dead || exclude?.has(e.id)) continue;
      // 관문은 일반 적보다 후순위 · 폐기물 더미(소환 구조물)는 우선 철거
      const d = Math.hypot(e.x - x, e.y - y) + (e.kind === 'gate' ? 90 : e.kind === 'dump' ? -70 : 0);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  private onScreen(e: Enemy) {
    return Math.abs(e.x - this.player.x) < this.w / 2 + 20 && Math.abs(e.y - this.player.y) < this.h / 2 + 20;
  }

  private fire(w: WeaponInst): boolean {
    const p = this.player;
    const dmg = this.wDmg(w);
    const color = w.def.color;
    const dim = this.dimNow;
    const aimAt = (range: number) => { const e = this.nearest(p.x, p.y, range); return e ? Math.atan2(e.y - p.y, e.x - p.x) : null; };
    switch (w.def.kind) {
      // ── 탈것 기본 공격 ──
      case 'bullet': {
        const a = aimAt(460) ?? (p.moving ? Math.atan2(p.dirY, p.dirX) : null);
        if (a === null) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) this.projs.push(this.mkProj('bullet', p.x, p.y, a + (i - (n - 1) / 2) * 0.12, 660, 5, dmg, 0, 0.8, color, 0));
        return true;
      }
      case 'splash': {
        const a = aimAt(this.wArea(w) + 40);
        if (a === null) return false;
        const n = this.wCount(w);
        this.slash(a, this.wArea(w), 0.7 + 0.1 * n, dmg, color);
        this.addWet(p.x + Math.cos(a) * this.wArea(w) * 0.6, p.y + Math.sin(a) * this.wArea(w) * 0.6, Math.max(28, this.wArea(w) * 0.45), true);
        for (let i = 0; i < n * 3; i++) {
          const aa = a + rand(-0.5, 0.5), s = rand(140, 320);
          this.pushFx({ kind: 'particle', x: p.x, y: p.y, vx: Math.cos(aa) * s, vy: Math.sin(aa) * s, color: '#B3E5FC', size: rand(2, 4), life: 0.35, max: 0.35 });
        }
        sfx.splash();
        return true;
      }
      case 'shotgun': {
        const a = aimAt(260);
        if (a === null) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) this.projs.push(this.mkProj('pellet', p.x, p.y, a + rand(-0.38, 0.38), rand(480, 600), 4, dmg, 1, 0.4, color, 0));
        sfx.swing();
        return true;
      }
      case 'cannon': {
        const a = aimAt(540);
        if (a === null) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * 16;
          this.projs.push(this.mkProj('beam', p.x - Math.sin(a) * off, p.y + Math.cos(a) * off, a, 760, 10, dmg, 999, 0.9, color, 0));
        }
        sfx.splash();
        return true;
      }
      case 'mortar': {
        const n = this.wCount(w);
        const hit = new Set<number>();
        let any = false;
        for (let i = 0; i < n; i++) {
          const e = this.nearest(p.x, p.y, 500, hit);
          if (!e) break;
          hit.add(e.id); any = true;
          this.strikes.push({ kind: 'mortar', x: e.x, y: e.y, r: this.wArea(w), delay: 0.65 + i * 0.1, total: 0.65 + i * 0.1, dmg, kb: 200, color, dim });
        }
        return any;
      }
      case 'laser':
      case 'chain': {
        let from = { x: p.x, y: p.y };
        const hit = new Set<number>();
        const pts = [{ x: p.x, y: p.y }];
        let target = this.nearest(p.x, p.y, this.wArea(w) * 1.3);
        if (!target) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n && target; i++) {
          hit.add(target.id);
          const mx = (from.x + target.x) / 2 + rand(-18, 18), my = (from.y + target.y) / 2 + rand(-18, 18);
          pts.push({ x: mx, y: my }, { x: target.x, y: target.y });
          this.damage(target, dmg, from.x, from.y, 60);
          from = { x: target.x, y: target.y };
          target = this.nearest(from.x, from.y, this.wArea(w), hit);
        }
        this.pushFx({ kind: 'bolt', pts, color, life: 0.16, max: 0.16 });
        sfx.zap();
        return true;
      }
      // ── 위인 무기 ──
      case 'rain': {
        const cands = this.targets.filter((e) => !e.dead && this.onScreen(e));
        if (cands.length === 0) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) {
          const e = cands[Math.floor(Math.random() * cands.length)];
          this.strikes.push({ kind: 'rain', x: e.x, y: e.y, r: this.wArea(w), delay: 0.35 + i * 0.08, total: 0.35 + i * 0.08, dmg, kb: 120, color, dim });
        }
        return true;
      }
      case 'split': {
        const e = this.nearest(p.x, p.y, 420);
        if (!e) return false;
        const a = Math.atan2(e.y - p.y, e.x - p.x);
        this.projs.push(this.mkProj('pea', p.x, p.y, a, 400, 7, dmg, 0, 1.4, color, this.wCount(w)));
        return true;
      }
      case 'boomerang': {
        const e = this.nearest(p.x, p.y, 400);
        if (!e) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) {
          const a = Math.atan2(e.y - p.y, e.x - p.x) + (i - (n - 1) / 2) * 0.5;
          this.projs.push(this.mkProj('leaf', p.x, p.y, a, 460, 10, dmg, 999, 2.4, color, 0));
        }
        sfx.swing();
        return true;
      }
      case 'roots': {
        let dx = p.dirX, dy = p.dirY;
        if (!p.moving) { const e = this.nearest(p.x, p.y, 400); if (e) { const d = Math.hypot(e.x - p.x, e.y - p.y) || 1; dx = (e.x - p.x) / d; dy = (e.y - p.y) / d; } }
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) {
          const dist = 40 + i * 34;
          this.strikes.push({ kind: 'root', x: p.x + dx * dist, y: p.y + dy * dist, r: this.wArea(w), delay: 0.05 + i * 0.055, total: 0.05 + i * 0.055, dmg, kb: 90, color, dim });
        }
        return true;
      }
      case 'scythe': {
        if (!this.nearest(p.x, p.y, this.wArea(w) + 30)) return false;
        const base = Math.atan2(p.dirY, p.dirX);
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) this.slash(base + (i / n) * TAU, this.wArea(w), Math.PI * 0.75, dmg, color);
        sfx.swing();
        return true;
      }
      case 'heal': {
        const heal = p.maxHp * 0.08;
        p.hp = Math.min(p.maxHp, p.hp + heal);
        this.pushFx({ kind: 'text', x: p.x, y: p.y - 28, text: `+${Math.round(heal)} HP`, color: '#7EF0B0', size: 13, life: 0.8, max: 0.8 });
        this.waves.push({ x: p.x, y: p.y, r: 10, maxR: this.wArea(w), speed: 420, dmg, kb: 340, hit: new Set(), color, width: 10, dim });
        return true;
      }
      case 'spore': {
        const e = this.nearest(p.x, p.y, 420);
        if (!e) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) {
          const a = Math.atan2(e.y - p.y, e.x - p.x) + (i - (n - 1) / 2) * 0.35;
          this.projs.push(this.mkProj('spore', p.x, p.y, a, 300, 8, dmg, 999, 1.6, color, 0));
        }
        return true;
      }
      case 'bell': {
        this.waves.push({ x: p.x, y: p.y, r: 10, maxR: this.wArea(w), speed: 900, dmg, kb: 60, hit: new Set(), color, width: 8, slow: 0.5, dim });
        if (!dim) this.shake = Math.max(this.shake, 4);
        sfx.boom();
        return true;
      }
      case 'hammer': {
        const R = this.wArea(w);
        if (!this.nearest(p.x, p.y, R + 20)) return false;
        this.aoe(p.x, p.y, R, dmg, 260);
        this.pushFx({ kind: 'ring', x: p.x, y: p.y, r: R, color, life: 0.3, max: 0.3 });
        this.turretBuff = 3;
        if (!dim) this.shake = Math.max(this.shake, 3);
        sfx.boom();
        return true;
      }
      case 'multiplier': {
        const e = this.nearest(p.x, p.y, 380);
        if (!e) return false;
        const n = this.wCount(w);
        this.explode(e.x, e.y, this.wArea(w), dmg, color);
        for (let i = 1; i < n; i++) {
          const o = this.nearest(e.x + rand(-80, 80), e.y + rand(-80, 80), 200);
          if (o) this.explode(o.x, o.y, this.wArea(w), dmg, color);
        }
        return true;
      }
      case 'hand': {
        const cands = this.enemies.filter((e) => !e.dead && this.onScreen(e));
        if (cands.length < 1) return false;
        const n = this.wCount(w);
        for (let i = 0; i < n; i++) {
          const c = cands[Math.floor(Math.random() * cands.length)];
          this.strikes.push({ kind: 'hand', x: c.x, y: c.y, r: this.wArea(w), delay: 0.55, total: 0.55, dmg, kb: 30, color, dim });
        }
        return true;
      }
      default:
        return false;
    }
  }

  private mkProj(kind: ProjKind, x: number, y: number, a: number, speed: number, r: number, dmg: number, pierce: number, life: number, color: string, split: number): Projectile {
    return { kind, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, dmg, pierce, life, t: 0, hit: new Set(), split, returning: false, trail: 0, color, dead: false, dim: this.dimNow };
  }
  private pushFx(f: Fx) {
    if (this.dimNow) {
      if (this.fxMinimal && (f.kind === 'particle' || f.kind === 'text')) return;
      f.dim = true;
    }
    this.fx.push(f);
  }
  private slash(a: number, R: number, spread: number, dmg: number, color: string) {
    const p = this.player;
    for (const e of this.targets) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > R + e.r) continue;
      let da = Math.atan2(e.y - p.y, e.x - p.x) - a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) <= spread / 2) this.damage(e, dmg, p.x, p.y, 200);
    }
    this.pushFx({ kind: 'arc', x: p.x, y: p.y, r: R, a, spread, color, life: 0.2, max: 0.2 });
  }
  private explode(x: number, y: number, r: number, dmg: number, color: string) {
    this.aoe(x, y, r, dmg, 140);
    this.pushFx({ kind: 'ring', x, y, r, color, life: 0.25, max: 0.25 });
    this.burst(x, y, color, 5);
  }
  private aoe(x: number, y: number, r: number, dmg: number, kb: number) {
    for (const e of this.targets) {
      if (e.dead) continue;
      if (Math.hypot(e.x - x, e.y - y) <= r + e.r) this.damage(e, dmg, x, y, kb);
    }
  }

  // ───────── forest support ─────────
  private updateForest(dt: number) {
    const p = this.player;
    const F = SURVIVOR.forest;
    const rate = this.turretBuff > 0 ? 1.3 : 1;
    // P1 이끼 카펫: 바퀴 아래 초록 이속 잔상
    if (this.forest.p1 && p.moving) {
      this.trailT -= dt;
      if (this.trailT <= 0) {
        this.trailT = 0.05;
        this.fx.push({ kind: 'particle', x: p.x - p.dirX * 16 + rand(-6, 6), y: p.y + 10 - p.dirY * 16 + rand(-3, 3), vx: -p.dirX * 30, vy: -p.dirY * 30, color: '#9CFF57', size: rand(2.5, 4.5), life: 0.4, max: 0.4 });
      }
    }
    // P2 포자 둔화 지대: 4초마다 에메랄드 포자 펄스
    for (const pad of this.pads) {
      pad.pulse -= dt;
      if (pad.pulse > 0) continue;
      pad.pulse = F.padPulse;
      const R = pad.r * 1.5;
      this.fx.push({ kind: 'ring', x: pad.x, y: pad.y, r: R, color: '#2ECC71', life: 0.6, max: 0.6 });
      for (let i = 0; i < 8; i++) { const a = rand(0, TAU); this.fx.push({ kind: 'particle', x: pad.x, y: pad.y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90 - 20, color: '#50E3A4', size: 3, life: 0.6, max: 0.6 }); }
      for (const e of this.enemies) {
        if (e.dead || e.kind === 'dump') continue;
        if (Math.hypot(e.x - pad.x, e.y - pad.y) < R + e.r) { e.padT = F.padPulse + 0.3; this.slowedIds.add(e.id); }
      }
    }
    // P3 씨앗 터렛: 뿌리내린 자리에서 가장 가까운 적·관문 자동 사격 (성소 안에서는 중립 정지)
    this.dimNow = true;
    if (!this.peace) this.turrets.forEach((tu, i) => {
      tu.kick = Math.max(0, tu.kick - dt * 6);
      if (Math.hypot(tu.x - p.x, tu.y - p.y) > F.turretReroot) {
        const a = (i / Math.max(1, this.turrets.length)) * TAU + this.t;
        const nx = p.x + Math.cos(a) * 80, ny = p.y + Math.sin(a) * 80;
        tu.x = this.blocked(this.tileAt(nx, ny), 'ground') ? p.x : nx;
        tu.y = this.blocked(this.tileAt(nx, ny), 'ground') ? p.y + 30 : ny;
        this.turretFx.push({ x: tu.x, y: tu.y, life: 0.6 });
        this.burst(tu.x, tu.y, '#9CCC65', 8);
      }
      tu.cd -= dt * rate;
      if (tu.cd > 0) return;
      const e = this.nearest(tu.x, tu.y, F.turretRange);
      if (!e) { tu.cd = 0.2; return; }
      tu.cd = F.turretCd;
      tu.aim = Math.atan2(e.y - tu.y, e.x - tu.x);
      tu.kick = 1;
      const pr = this.mkProj('seed', tu.x + Math.cos(tu.aim) * 12, tu.y + Math.sin(tu.aim) * 12, tu.aim, 470, 5, this.forest.turretDmg * Math.sqrt(sectorScale(this.cls, this.curSector)), 0, 1.1, '#D4E157', 0);
      pr.src = 'turret'; pr.dim = false;
      this.projs.push(pr);
    });
    this.dimNow = false;
    for (const f of this.turretFx) f.life -= dt;
    this.turretFx = this.turretFx.filter((f) => f.life > 0);
    // P4 수호목: 12초 충전 → 넉백 · 체력 회복 · 지면 녹화 충격파
    if (this.forest.trees > 0) {
      const tp = this.treePos;
      if (Math.hypot(tp.x - p.x, tp.y - p.y) > F.treeReroot) {
        const nx = p.x, ny = p.y - 80;
        this.treePos = this.blocked(this.tileAt(nx, ny), 'ground') ? { x: p.x, y: p.y + 60 } : { x: nx, y: ny };
        this.burst(this.treePos.x, this.treePos.y, '#E0B021', 14);
      }
      if (!this.peace) this.shockTimer -= dt;
      if (this.shockTimer <= 0) {
        this.shockTimer = this.forest.shockInterval;
        this.treeShock();
      }
    }
  }
  private treeShock() {
    const p = this.player, tp = this.treePos;
    this.rep.shockCount += 1;
    this.waves.push({ x: tp.x, y: tp.y, r: 20, maxR: 560, speed: 950, dmg: this.forest.shockDmg * this.enemyHpMult() * 0.6, kb: 360, hit: new Set(), color: '#E0B021', width: 22, dim: false, src: 'tree' });
    this.fx.push({ kind: 'ring', x: tp.x, y: tp.y, r: 300, color: '#1B5E20', life: 0.8, max: 0.8 });
    this.shake = Math.max(this.shake, 7);
    sfx.boom();
    if (Math.hypot(p.x - tp.x, p.y - tp.y) < 560 && this.ending < 0) {
      const heal = Math.min(this.forest.shockHeal, p.maxHp - p.hp);
      if (heal > 0) { p.hp += heal; this.rep.treeHeal += heal; }
      this.fx.push({ kind: 'text', x: p.x, y: p.y - 40, text: `+${Math.round(this.forest.shockHeal)} HP`, color: '#7CFC00', size: 15, life: 1, max: 1 });
    }
    // 꽃·이끼 확산
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rand(-0.2, 0.2), d = rand(90, 190);
      this.addWet(tp.x + Math.cos(a) * d, tp.y + Math.sin(a) * d, rand(40, 58), false, true);
      this.fx.push({ kind: 'bloom', x: tp.x + Math.cos(a) * d, y: tp.y + Math.sin(a) * d, color: ['#FF8FB1', '#FFD54F', '#FFFFFF', '#CE93D8'][i % 4], size: rand(4, 6), life: 1.6, max: 1.6 });
    }
  }

  // ───────── v4.3 비·물 공격 → 지면 복원 ─────────
  /** water=true: 물 공격(회복 입자) · moss=true: 숲 녹화(즉시 초록) */
  private addWet(x: number, y: number, r: number, water: boolean, moss = false) {
    const tl = this.tileAt(x, y);
    if (tl === T.WALL || tl === T.CAMP || tl === T.GATE || tl === T.WATER) return;
    for (const w of this.wets) {
      if (Math.hypot(w.x - x, w.y - y) < Math.max(w.r, r) * 0.55) {
        w.r = Math.min(96, Math.max(w.r, r) + 3);
        if (water) w.water = true;
        return;
      }
    }
    this.wets.push({ x, y, r, age: moss ? 1 : 0, seed: Math.random() * 1000, water });
    if (water) {
      this.rep.wetPatches += 1;
      // 정화 진행도 소폭 보너스 (구획당 필요량의 15%까지)
      const sec = this.sectorAt(x, y);
      if (!this.cleared.has(sec) && !isBossSector(sec)) {
        const cap = this.purgeNeed() * 0.15;
        const b = this.wetBonus[sec] ?? 0;
        if (b < cap) {
          this.wetBonus[sec] = b + 0.35;
          this.sectorKills[sec] = (this.sectorKills[sec] ?? 0) + 0.35;
          if (this.sectorKills[sec] >= this.purgeNeed()) this.clearSector(sec, false);
        }
      }
    } else this.rep.mossPatches += 1;
    if (this.wets.length > 90) this.wets.shift();
  }
  private updateWets(dt: number) {
    const p = this.player;
    let onWet = false;
    for (const w of this.wets) {
      w.age += dt;
      if (!w.water || w.age < 0.5) continue;
      const vis = Math.abs(w.x - p.x) < this.w && Math.abs(w.y - p.y) < this.h;
      if (vis && Math.random() < dt * 2.2) this.fx.push({ kind: 'particle', x: w.x + rand(-w.r, w.r) * 0.7, y: w.y + rand(-w.r, w.r) * 0.5, vx: 0, vy: -38, color: '#9CFF57', size: rand(1.5, 3), life: 0.9, max: 0.9 });
      if (!onWet && Math.hypot(w.x - p.x, w.y - p.y) < w.r) onWet = true;
    }
    if (onWet && p.hp < p.maxHp) {
      const h = Math.min(SURVIVOR.forest.wetHeal * dt, p.maxHp - p.hp);
      p.hp += h; this.healAcc += h; this.rep.rainHeal += h;
    }
    this.healTxtT -= dt;
    if (this.healTxtT <= 0 && this.healAcc >= 1) {
      this.healTxtT = 0.8;
      this.fx.push({ kind: 'text', x: p.x + rand(-8, 8), y: p.y - 34, text: `+${Math.round(this.healAcc)} HP`, color: '#7CFC00', size: 13, life: 0.8, max: 0.8 });
      this.healAcc = 0;
    }
  }

  // ───────── enemies ─────────
  private updateEnemies(dt: number) {
    const p = this.player;
    const ram = this.vehicle.ram ? this.vehicle.ram * vehicleMults(this.cfg.vehicleStage).dmg * this.atkMult * Math.sqrt(sectorScale(this.cls, this.curSector)) : 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.flash = Math.max(0, e.flash - dt);
      e.slowT = Math.max(0, e.slowT - dt);
      e.wob += dt * 8;
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      // 덩굴 훅으로 끌려오는 중
      if (e.hooked > 0) {
        e.hooked -= dt;
        const stop = e.r + p.r + 30;
        if (d > stop) { const s = Math.min(d - stop, 1400 * dt); e.x += (dx / d) * s; e.y += (dy / d) * s; }
        continue;
      }
      if (e.stunT > 0) { e.stunT -= dt; e.x += e.kbx * dt; e.y += e.kby * dt; e.kbx *= Math.exp(-9 * dt); e.kby *= Math.exp(-9 * dt); continue; }

      let slow = e.slowT > 0 ? 1 - e.slowAmt : 1;
      if (e.kind !== 'dump') for (const pad of this.pads) if (Math.abs(e.x - pad.x) < pad.r && Math.hypot(e.x - pad.x, e.y - pad.y) < pad.r) { e.padT = Math.max(e.padT ?? 0, 0.6); this.slowedIds.add(e.id); break; }
      if ((e.padT ?? 0) > 0) { e.padT = Math.max(0, e.padT! - dt); slow *= 1 - SURVIVOR.forest.padSlow; }
      const tile = this.tileAt(e.x, e.y);
      if (!e.flying && tile === T.WATER) slow *= 0.65;
      const mode = e.flying ? 'air' : 'ground';

      // ── v4.4 성소 어그로 해제: 추격을 멈추고 원래 위치로 복귀 ──
      if (this.peace && e.kind !== 'dump') {
        e.tele = null; e.dashT = 0;
        const hx = e.hx - e.x, hy = e.hy - e.y, hd = Math.hypot(hx, hy);
        if (hd > 6) this.moveBy(e, (hx / hd) * e.speed * 0.9 * dt, (hy / hd) * e.speed * 0.9 * dt, e.r * 0.6, mode);
        this.moveBy(e, e.kbx * dt, e.kby * dt, e.r * 0.6, mode);
        e.kbx *= Math.exp(-9 * dt); e.kby *= Math.exp(-9 * dt);
        continue;
      }
      // ── 유형별 전술 행동 ──
      let hold = false; // true 면 기본 추격 이동 생략
      if (e.kind === 'dump') {
        // 구조물형: 고정 · 플레이어가 근처면 해충 지속 소환
        hold = true;
        e.shotCd -= dt;
        if (e.shotCd <= 0 && d < 760 && this.ending < 0) {
          e.shotCd = Math.max(1.1, 2.2 - this.overtime * 0.25);
          if (this.enemies.length < SURVIVOR.maxEnemies) {
            const n = randi(2, 3);
            for (let i = 0; i < n; i++) {
              const a = Math.random() * TAU;
              const x = e.x + Math.cos(a) * (e.r + 12), y = e.y + Math.sin(a) * (e.r + 12);
              if (this.free(x, y, 8, 'ground')) this.spawnEnemy('pest', x, y, e.sector);
            }
            this.fx.push({ kind: 'ring', x: e.x, y: e.y, r: e.r + 14, color: '#8E5CD9', life: 0.3, max: 0.3 });
          }
        }
      } else if (e.kind === 'spore') {
        // 원거리형: 220~300 거리 유지 + 직선 탄막
        e.shotCd -= dt;
        if (d < 300 && d > 150) hold = true;
        if (d <= 150) { this.moveBy(e, -(dx / d) * e.speed * slow * dt, -(dy / d) * e.speed * slow * dt, e.r * 0.6, mode); hold = true; }
        if (e.shotCd <= 0 && d < 420 && this.ending < 0) {
          e.shotCd = rand(1.8, 2.4);
          const a = Math.atan2(dy, dx);
          this.eshots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, r: 5, dmg: e.dmg * 1.1, life: 2.2, color: '#FF8A2A', dead: false });
        }
      } else if (e.kind === 'ember') {
        e.dashCd -= dt;
        if (e.dashT <= 0 && e.dashCd <= 0 && d < 300) {
          e.dashT = 0.35; e.dashCd = 2.0;
          e.dvx = (dx / d) * 300; e.dvy = (dy / d) * 300;
        }
      } else if (e.kind === 'logger') {
        // 대형 벌목기: 붉은 예고선 → 직선 돌진 · 드론 소환
        e.dashCd -= dt; e.summonCd -= dt;
        if (e.tele) {
          e.tele.t -= dt; hold = true;
          if (e.tele.t <= 0) { e.dashT = 0.75; e.dvx = e.tele.ax * 520; e.dvy = e.tele.ay * 520; e.tele = null; this.shake = Math.max(this.shake, 6); sfx.boom(); }
        } else if (e.dashT <= 0 && e.dashCd <= 0 && d < 520) {
          e.tele = { t: 0.9, ax: dx / d, ay: dy / d }; e.dashCd = 3.4;
        }
        if (e.summonCd <= 0 && this.ending < 0) {
          e.summonCd = 6.5;
          for (let i = 0; i < 2 + Math.min(2, this.overtime); i++) this.spawnEnemy('drone', e.x + rand(-60, 60), e.y + rand(-60, 60), e.sector);
          this.fx.push({ kind: 'text', x: e.x, y: e.y - e.r - 18, text: '드론 소환!', color: '#B0BEC5', size: 13, life: 0.9, max: 0.9 });
        }
      } else if (e.kind === 'firecore') {
        // 대형 산불핵: 360도 불씨 탄막 · 불씨 정령 소환
        e.shotCd -= dt; e.summonCd -= dt;
        if (e.shotCd <= 0 && d < 640 && this.ending < 0) {
          e.shotCd = 2.6;
          const n = 14 + Math.min(6, this.overtime * 2), off = e.wob;
          for (let i = 0; i < n; i++) {
            const a = off + (i / n) * TAU;
            this.eshots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, r: 6, dmg: e.dmg * 0.55, life: 3.2, color: '#FF5A1F', dead: false });
          }
          sfx.boom();
        }
        if (e.summonCd <= 0 && this.ending < 0) {
          e.summonCd = 5.5;
          for (let i = 0; i < 3; i++) this.spawnEnemy('ember', e.x + rand(-50, 50), e.y + rand(-50, 50), e.sector);
        }
      }
      if (e.dashT > 0) {
        e.dashT -= dt;
        this.moveBy(e, e.dvx * dt * slow, e.dvy * dt * slow, e.r * 0.6, mode);
        if (Math.random() < 0.5) this.fx.push({ kind: 'particle', x: e.x, y: e.y, vx: rand(-20, 20), vy: rand(-20, 20), color: e.kind === 'logger' ? '#FFB74D' : '#FF5A1F', size: 3, life: 0.3, max: 0.3 });
      } else if (!hold) {
        const dir = e.flying ? null : this.flowDir(e);
        const ux = dir ? dir.x : dx / d, uy = dir ? dir.y : dy / d;
        this.moveBy(e, ux * e.speed * slow * dt, uy * e.speed * slow * dt, e.r * 0.6, mode);
      }
      this.moveBy(e, e.kbx * dt, e.kby * dt, e.r * 0.6, mode);
      const decay = Math.exp(-9 * dt);
      e.kbx *= decay; e.kby *= decay;

      // ATV 접촉 넉백
      if (ram > 0 && d < e.r + p.r + 6 && (e.hitAt.ram ?? 0) <= this.t) {
        e.hitAt.ram = this.t + 0.4;
        this.dimNow = false;
        this.damage(e, ram, p.x, p.y, 340);
      }
      if (this.ending < 0 && p.inv <= 0 && e.dmg > 0 && d < e.r + p.r - 2) {
        const dmg = e.dmg * (ram > 0 ? 0.6 : 1);
        p.hp -= dmg;
        p.inv = 0.5;
        if (e.kind === 'ember') {
          p.overheat = 2;
          this.fx.push({ kind: 'text', x: p.x, y: p.y - 42, text: '과열! 공속 저하', color: '#FF7043', size: 12, life: 0.9, max: 0.9 });
        }
        this.shake = Math.max(this.shake, 5);
        sfx.hurt();
        this.fx.push({ kind: 'text', x: p.x, y: p.y - 26, text: `-${Math.round(dmg)}`, color: '#FF6E6E', size: 14, life: 0.7, max: 0.7 });
      }
    }
    // 가벼운 분리 (겹침 완화)
    const es = this.enemies;
    for (let i = 0; i < es.length; i += 2) {
      const a = es[i]; const b = es[(i + 7) % es.length];
      if (!a || !b || a === b || a.kind === 'dump' || b.kind === 'dump') continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      const min = a.r + b.r;
      if (d > 0 && d < min) {
        const push = (min - d) / 2;
        this.moveBy(a, -(dx / d) * push, -(dy / d) * push, a.r * 0.6, a.flying ? 'air' : 'ground');
        this.moveBy(b, (dx / d) * push, (dy / d) * push, b.r * 0.6, b.flying ? 'air' : 'ground');
      }
    }
  }

  private damage(e: Enemy, dmg: number, fx: number, fy: number, kb: number) {
    if (e.dead) return;
    // v4.3 P2 포자 둔화 표식: 받는 피해 +20% · 피해 출처 집계
    const vuln = !e.gate && (e.padT ?? 0) > 0 ? 1 + SURVIVOR.forest.padVuln : 1;
    dmg *= vuln;
    // v4.4 파스퇴르(자원 파밍): 부식 오라 안 적 방어 약화 → 받는 피해 +15%
    const pa = this.pasteurR;
    if (pa > 0 && !e.gate && Math.hypot(e.x - this.player.x, e.y - this.player.y) < pa + e.r) dmg *= 1 + ROLE_EFFECTS.pasteurVuln;
    const dealt = Math.min(dmg, Math.max(0, e.hp));
    const base = dealt / vuln;
    if (this.srcNow === 'squad') this.rep.squadDmg += base;
    else { this.rep.forestDmg += base; if (this.srcNow === 'turret') this.rep.turretDmg += base; else this.rep.shockDmg += base; }
    if (vuln > 1) { this.rep.padDmg += dealt - base; this.rep.forestDmg += dealt - base; }
    e.hp -= dmg;
    e.flash = 0.08;
    if (e.gate) {
      e.gate.lastHit = this.t; e.gate.touched = true;
      this.lastGate = e;
      const th = SECTOR_RULES.gateAlarms;
      if (e.hp > 0 && e.gate.alarms < th.length && e.hp / e.maxHp <= th[e.gate.alarms]) { e.gate.alarms += 1; this.gateAlarm(e); }
    } else if (e.kind !== 'dump') {
      const dx = e.x - fx, dy = e.y - fy, d = Math.hypot(dx, dy) || 1;
      const kbScale = isBossKind(e.kind) ? 0.12 : 1;
      e.kbx += (dx / d) * kb * kbScale; e.kby += (dy / d) * kb * kbScale;
    }
    this.pushFx({ kind: 'text', x: e.x + rand(-6, 6), y: e.y - e.r, text: `${Math.round(dmg)}`, color: this.srcNow !== 'squad' ? '#9CFF57' : dmg >= 30 ? '#FFD54F' : '#FFFFFF', size: dmg >= 30 ? 15 : 12, life: 0.55, max: 0.55 });
    sfx.hit();
    if (isBossKind(e.kind)) this.shake = Math.max(this.shake, 2);
    if (e.hp <= 0) {
      if (e.kind === 'gate') this.openGate(e, true);
      else this.kill(e);
    }
  }

  private kill(e: Enemy) {
    e.dead = true;
    this.kills += 1;
    sfx.kill();
    const kind = e.kind as ThreatId;
    const boss = isBossKind(e.kind);
    const def = THREATS[kind];
    const wasDim = this.dimNow;
    this.dimNow = false;
    this.burst(e.x, e.y, def.color, boss ? 40 : e.kind === 'dump' ? 22 : 7);
    const rm = sectorRewardMult(this.cls, e.sector);
    // 영구 스탯 흡수 + 도감 정화 수
    this.killsBy[kind] = (this.killsBy[kind] ?? 0) + 1;
    this.gainedAbs = addAbsorb(this.gainedAbs, def.absorb);
    if (boss || e.kind === 'ember' || e.kind === 'spore' || e.kind === 'dump') {
      const [k, v] = Object.entries(def.absorb)[0] as [keyof Absorbed, number];
      const label = { speedPct: '이속', hp: '내구도', atkPct: '정화력', magnetPct: '자석' }[k];
      this.fx.push({ kind: 'text', x: e.x, y: e.y - 24, text: boss ? '전 스탯 흡수!' : `${label} +${v}${k === 'hp' ? '' : '%'} 흡수`, color: '#FFB74D', size: 11, life: 0.9, max: 0.9 });
    }
    // 폐수 슬러지: 3초 감속 오염 웅덩이
    if (e.kind === 'sludge') this.pools.push({ x: e.x, y: e.y, r: 46, life: 3, max: 3 });
    // 양분 입자
    const bioN = boss ? 12 : e.kind === 'dump' ? 4 : 1;
    for (let i = 0; i < bioN; i++) this.drop('bio', e.x, e.y, boss ? 2 : e.bio);
    const seedChance: Record<ThreatId, number> = { pest: 0.05, sludge: 0.12, spore: 0.16, drone: 0.18, dump: 1, ember: 0.12, logger: 0, firecore: 0 };
    // v4.4 이시진(자원 파밍): P1 재료 드롭률 ×1.5
    if (Math.random() < seedChance[kind] * (this.inSquad('li_shizhen') ? ROLE_EFFECTS.lishizhenSeed : 1)) this.drop('seed', e.x, e.y, 1);
    if (e.kind === 'dump') for (let i = 0; i < 6; i++) this.drop('gold', e.x, e.y, 2 * rm);
    const keynes = this.weapons.find((w) => w.def.kind === 'multiplier');
    let goldChance = 0.12;
    if (keynes) goldChance += 0.2 + 0.05 * keynes.stage;
    if (Math.random() < goldChance) this.drop('gold', e.x, e.y, (Math.random() < 0.3 ? 2 : 1) * rm);
    this.gain('cg', 0.4 * rm);
    if (keynes && !boss && Math.random() < 0.22) { this.dimNow = keynes.slot >= 1; this.explode(e.x, e.y, 46 * keynes.areaMult, this.wDmg(keynes) * 0.6, keynes.def.color); this.dimNow = false; }

    // 구획 정화 진행 (폐기물 더미는 3체분)
    if (!boss) {
      this.sectorKills[e.sector] = (this.sectorKills[e.sector] ?? 0) + (e.kind === 'dump' ? 3 : 1);
      if (!this.cleared.has(e.sector) && !isBossSector(e.sector) && this.sectorKills[e.sector] >= this.purgeNeed()) this.clearSector(e.sector, false);
    }
    if (e.kind === 'dump') this.setBanner('무단 폐기물 철거!', `해충 소환 중단 · 자석 반경 +${THREATS.dump.absorb.magnetPct}% 흡수`, '#C8B6A6');

    if (boss) {
      this.gateBossKills.push(e.sector);
      this.shake = 18;
      this.flashScreen = 0.5;
      sfx.boom();
      for (const q of this.eshots) q.dead = true;
      this.gain('cg', this.phaseCfg.bossCg * rm);
      for (let i = 0; i < 20; i++) this.drop('seed', e.x, e.y, 1);
      for (let i = 0; i < 25; i++) this.drop('gold', e.x, e.y, 2 * rm);
      const n = randi(SECTOR_RULES.gateBossFragments[0], SECTOR_RULES.gateBossFragments[1]);
      for (let i = 0; i < n; i++) { const pid = this.pickFragPid(); this.drop('frag', e.x, e.y, 1, pid); }
      this.fx.push({ kind: 'text', x: e.x, y: e.y - 50, text: `${def.name} 격파!`, color: '#FFD54F', size: 22, life: 1.4, max: 1.4 });
      if (isBossSector(e.sector)) this.clearSector(e.sector, true);
      else this.setBanner(`${def.name} 격파! (테스트)`, `위인 조각 ×${n} · 전 스탯 흡수`, '#FFD54F');
    }
    this.dimNow = wasDim;
  }

  // ───────── 적 탄막 · 오염 웅덩이 ─────────
  private updateEShots(dt: number) {
    const p = this.player;
    for (const q of this.eshots) {
      if (q.dead) continue;
      q.life -= dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.life <= 0) { q.dead = true; continue; }
      const tl = this.tileAt(q.x, q.y);
      if (tl === T.WALL || tl === T.CAMP || tl === T.GATE) { q.dead = true; continue; }
      if (this.sancs.some((sc) => sc.cd <= 0 && Math.hypot(q.x - sc.x, q.y - sc.y) < sc.r)) { q.dead = true; this.burst(q.x, q.y, '#FFF59D', 3); continue; }
      if (this.ending < 0 && Math.hypot(q.x - p.x, q.y - p.y) < q.r + p.r - 3) {
        q.dead = true;
        if (p.inv > 0) continue;
        p.hp -= q.dmg; p.inv = 0.35;
        this.shake = Math.max(this.shake, 4);
        sfx.hurt();
        this.fx.push({ kind: 'text', x: p.x, y: p.y - 26, text: `-${Math.round(q.dmg)}`, color: '#FF6E6E', size: 14, life: 0.7, max: 0.7 });
      }
    }
  }
  private updatePools(dt: number) {
    for (const q of this.pools) q.life -= dt;
    this.pools = this.pools.filter((q) => q.life > 0);
  }

  private drop(kind: Pickup['kind'], x: number, y: number, value: number, pid?: string) {
    const a = Math.random() * TAU, s = rand(30, kind === 'bio' ? 70 : 140);
    this.pickups.push({ kind, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, value, attracted: false, dead: false, t: 0, pid });
  }
  private burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = rand(40, 160);
      this.pushFx({ kind: 'particle', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, color, size: rand(2, 4), life: rand(0.25, 0.5), max: 0.5 });
    }
  }
  private setBanner(text: string, sub: string, color: string, life = 2.2) {
    this.banner = { text, sub, life, max: life, color };
  }

  // ───────── projectiles / strikes / waves / zones ─────────
  private updateProjectiles(dt: number) {
    const p = this.player;
    for (const pr of this.projs) {
      if (pr.dead) continue;
      this.dimNow = pr.dim;
      this.srcNow = pr.src ?? 'squad';
      pr.t += dt; pr.life -= dt;
      if (pr.life <= 0) { pr.dead = true; continue; }
      if (pr.kind === 'leaf') {
        if (!pr.returning && pr.t > 0.6) { pr.returning = true; pr.hit.clear(); }
        if (pr.returning) {
          const dx = p.x - pr.x, dy = p.y - pr.y, d = Math.hypot(dx, dy) || 1;
          pr.vx = (dx / d) * 560; pr.vy = (dy / d) * 560;
          if (d < 20) { pr.dead = true; continue; }
        } else {
          const e = this.nearest(pr.x, pr.y, 220);
          if (e) {
            const a = Math.atan2(e.y - pr.y, e.x - pr.x), cur = Math.atan2(pr.vy, pr.vx);
            let da = Math.atan2(Math.sin(a - cur), Math.cos(a - cur));
            da = Math.max(-6 * dt, Math.min(6 * dt, da));
            const sp = Math.hypot(pr.vx, pr.vy);
            pr.vx = Math.cos(cur + da) * sp; pr.vy = Math.sin(cur + da) * sp;
          }
        }
      }
      const mx = pr.vx * dt, my = pr.vy * dt;
      pr.x += mx; pr.y += my;
      // 덩굴 벽·바리케이드 충돌 (잎날·포자는 통과)
      if (pr.kind !== 'leaf' && pr.kind !== 'spore') {
        const tl = this.tileAt(pr.x, pr.y);
        if (tl === T.WALL || tl === T.CAMP) { pr.dead = true; this.burst(pr.x, pr.y, '#5D7B4A', 2); continue; }
      }
      // 습지 보트 물대포: 물줄기 경로 지면 복원
      if (pr.kind === 'beam' && pr.t < 0.5) {
        pr.trail += Math.hypot(mx, my);
        if (pr.trail >= 110) { pr.trail = 0; this.addWet(pr.x, pr.y, 30, true); }
      }
      if (pr.kind === 'spore') {
        pr.trail += Math.hypot(mx, my);
        if (pr.trail >= 34) {
          pr.trail = 0;
          const w = this.weapons.find((x) => x.def.kind === 'spore');
          this.zones.push({ x: pr.x, y: pr.y, r: w ? this.wArea(w) : 22, life: 2.4, maxLife: 2.4, dmg: pr.dmg * 0.4, color: pr.color, dim: pr.dim });
        }
      }
      for (const e of this.targets) {
        if (e.dead || pr.hit.has(e.id)) continue;
        if (Math.abs(e.x - pr.x) > e.r + pr.r || Math.abs(e.y - pr.y) > e.r + pr.r) continue;
        if (Math.hypot(e.x - pr.x, e.y - pr.y) > e.r + pr.r) continue;
        pr.hit.add(e.id);
        this.damage(e, pr.dmg, pr.x - pr.vx * 0.01, pr.y - pr.vy * 0.01, pr.kind === 'leaf' ? 90 : pr.kind === 'beam' ? 60 : 140);
        if (pr.kind === 'pea' && pr.split > 0) {
          const base = Math.atan2(pr.vy, pr.vx);
          for (let i = 0; i < pr.split; i++) {
            const a = base + (i - (pr.split - 1) / 2) * 0.55 + rand(-0.1, 0.1);
            const child = this.mkProj('peaSmall', pr.x, pr.y, a, 360, 5, pr.dmg * 0.55, 0, 0.6, pr.color, 0);
            child.hit.add(e.id);
            this.projs.push(child);
          }
          this.burst(pr.x, pr.y, pr.color, 3);
        }
        pr.pierce -= 1;
        if (pr.pierce < 0) { pr.dead = true; break; }
      }
    }
    this.dimNow = false;
    this.srcNow = 'squad';
  }

  private updateStrikes(dt: number) {
    const keep: Strike[] = [];
    for (const s of this.strikes) {
      this.dimNow = s.dim;
      s.delay -= dt;
      if (s.kind === 'hand' && s.delay > 0) {
        for (const e of this.enemies) {
          if (e.dead || isBossKind(e.kind) || e.kind === 'dump') continue;
          const dx = s.x - e.x, dy = s.y - e.y, d = Math.hypot(dx, dy);
          if (d < s.r * 2.4 && d > 4) this.moveBy(e, (dx / d) * 260 * dt, (dy / d) * 260 * dt, e.r * 0.6, e.flying ? 'air' : 'ground');
        }
      }
      if (s.delay > 0) { keep.push(s); continue; }
      this.aoe(s.x, s.y, s.r, s.dmg, s.kb);
      if (s.kind === 'rain') {
        this.pushFx({ kind: 'column', x: s.x, y: s.y, r: s.r, color: s.color, life: 0.3, max: 0.3 });
        this.fx.push({ kind: 'rainfx', x: s.x, y: s.y, r: s.r, life: 0.9, max: 0.9, dim: s.dim && this.fxMinimal });
        this.burst(s.x, s.y, '#9AD8FF', 8); sfx.splash();
        this.addWet(s.x, s.y, Math.max(34, s.r * 0.95), true);
      }
      else if (s.kind === 'root') { this.pushFx({ kind: 'spike', x: s.x, y: s.y, r: s.r, color: s.color, life: 0.35, max: 0.35 }); }
      else if (s.kind === 'mortar') { this.pushFx({ kind: 'ring', x: s.x, y: s.y, r: s.r, color: '#FFAB40', life: 0.35, max: 0.35 }); this.burst(s.x, s.y, '#FFAB40', 10); this.shake = Math.max(this.shake, 4); sfx.boom(); }
      else { this.pushFx({ kind: 'ring', x: s.x, y: s.y, r: s.r, color: s.color, life: 0.35, max: 0.35 }); if (!s.dim) this.shake = Math.max(this.shake, 6); sfx.boom(); }
    }
    this.strikes = keep;
    this.dimNow = false;
  }

  private updateWaves(dt: number) {
    const keep: Wave[] = [];
    for (const wv of this.waves) {
      this.dimNow = wv.dim;
      this.srcNow = wv.src ?? 'squad';
      wv.r += wv.speed * dt;
      for (const e of this.targets) {
        if (e.dead || wv.hit.has(e.id)) continue;
        const d = Math.hypot(e.x - wv.x, e.y - wv.y);
        if (d <= wv.r + e.r && d >= wv.r - wv.width * 2 - e.r) {
          wv.hit.add(e.id);
          if (wv.slow) { e.slowT = 2; e.slowAmt = wv.slow; }
          this.damage(e, wv.dmg, wv.x, wv.y, wv.kb);
        }
      }
      if (wv.r < wv.maxR) keep.push(wv);
    }
    this.waves = keep;
    this.dimNow = false;
    this.srcNow = 'squad';
  }

  private updateZones(dt: number) {
    const keep: Zone[] = [];
    for (const z of this.zones) {
      this.dimNow = z.dim;
      z.life -= dt;
      for (const e of this.targets) {
        if (e.dead) continue;
        if (Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.r && (e.hitAt.zone ?? 0) <= this.t) {
          e.hitAt.zone = this.t + 0.5;
          this.damage(e, z.dmg, z.x, z.y, 0);
        }
      }
      if (z.life > 0) keep.push(z);
    }
    this.zones = keep;
    this.dimNow = false;
  }

  // ───────── v4.4 고목 성소 ─────────
  /** ① 어그로 해제 ② 중립 휴식(공격 정지 · 초당 최대 HP 15% 회복) ③ 경계 침입 일반 몹 소멸(드롭 0·킬수 0) ④ 관문 보스 튕김 */
  private updateSanctuary(dt: number) {
    const p = this.player;
    const was = this.peace;
    this.peace = null;
    const live = this.ending < 0;
    for (const sc of this.sancs) {
      sc.phase += dt;
      // 비활성(불 0 · 회색 링): 전투 시간으로 30초 재충전 → 불 5개 재점등
      if (sc.cd > 0) {
        if (live) sc.cd -= dt;
        if (sc.cd <= 0) {
          sc.cd = 0; sc.fires = SANCTUARY.fires; sc.outT = 99;
          this.fx.push({ kind: 'ring', x: sc.x, y: sc.y, r: sc.r + 8, color: '#FFE082', life: 0.6, max: 0.6 });
          if (Math.hypot(p.x - sc.x, p.y - sc.y) < SPX * 0.6) this.setBanner('🔥 성소 재점등', `불 ${SANCTUARY.fires}개 · 다시 진입 가능`, '#FFE082', 1.0);
        }
      }
      const d = Math.hypot(p.x - sc.x, p.y - sc.y);
      if (!sc.inside) {
        sc.outT += dt;
        // 진입 = 경계 안 + 활성 상태
        if (d < sc.r && sc.cd <= 0 && sc.fires > 0) {
          sc.inside = true;
          // 경계 떨림 방지: 완전히 나온 뒤 2초 이상 지난 재진입만 불 1개 소모
          if (sc.outT >= SANCTUARY.reentryGrace) {
            sc.fires -= 1;
            this.burst(sc.x + Math.cos(this.fireAngle(sc, sc.fires)) * sc.r, sc.y + Math.sin(this.fireAngle(sc, sc.fires)) * sc.r, '#FFE082', 8);
          }
        }
      } else if (d > sc.r + p.r) {
        // 완전히 이탈 — 불 0이면 비활성 + 30초 쿨타임
        sc.inside = false;
        sc.outT = 0;
        if (sc.fires <= 0) {
          sc.cd = SANCTUARY.cooldown;
          this.setBanner('성소 불 소진 · 비활성', `${SANCTUARY.cooldown}초 뒤 재점등`, '#B0BEC5', 1.2);
        }
      }
      if (sc.inside && !this.peace) this.peace = sc;
    }
    if (this.peace && !was) {
      this.setBanner('🕊 고목 성소 · 시간 정지', `남은 불 ${this.peace.fires}/${SANCTUARY.fires} · 공격 정지 · 추격 해제 · 초당 HP 15% 회복`, '#FFE082', 1.4);
      sfx.join();
    }
    if (!this.peace && was) this.setBanner('성소를 떠났습니다', '자동 공격 · 시간 재개', '#B9F6A0', 1.0);
    if (this.peace && this.ending < 0) {
      const h = Math.min(p.maxHp * SANCTUARY.healPctPerSec * dt, p.maxHp - p.hp);
      if (h > 0) { p.hp += h; this.peaceHealAcc += h; this.sancHeal += h; }
      this.peaceTxtT -= dt;
      if (this.peaceTxtT <= 0 && this.peaceHealAcc >= 1) {
        this.peaceTxtT = 0.45;
        this.fx.push({ kind: 'text', x: p.x + rand(-10, 10), y: p.y - 36, text: `+${Math.round(this.peaceHealAcc)} HP`, color: '#7CFC00', size: 14, life: 0.8, max: 0.8 });
        this.peaceHealAcc = 0;
      }
    }
    // 경계 판정 (플레이어 위치와 무관하게 항상)
    if (!this.sancs.length) return;
    for (const e of this.enemies) {
      if (e.dead || e.kind === 'dump' || e.kind === 'gate') continue;
      for (const sc of this.sancs) {
        if (sc.cd > 0) continue; // 비활성 성소: 소멸·튕김 효과 꺼짐
        if (Math.abs(e.x - sc.x) > sc.r + e.r + 2 || Math.abs(e.y - sc.y) > sc.r + e.r + 2) continue;
        const dx = e.x - sc.x, dy = e.y - sc.y, d = Math.hypot(dx, dy) || 1;
        if (d >= sc.r + e.r) continue;
        if (isBossKind(e.kind)) {
          // ④ 관문 보스: 소멸하지 않고 경계 밖으로 튕겨남
          const out = sc.r + e.r + 4;
          e.x = sc.x + (dx / d) * out; e.y = sc.y + (dy / d) * out;
          e.kbx = (dx / d) * 520; e.kby = (dy / d) * 520;
          e.tele = null; e.dashT = 0; e.stunT = 0.25;
          this.sancBounce += 1;
          this.fx.push({ kind: 'ring', x: sc.x, y: sc.y, r: sc.r + 6, color: '#FFD54F', life: 0.4, max: 0.4 });
          this.fx.push({ kind: 'text', x: e.x, y: e.y - e.r - 10, text: '성소 결계!', color: '#FFE082', size: 14, life: 0.8, max: 0.8 });
        } else {
          // ③ 일반 위협요소: 즉시 소멸 — 드롭 0 · 구획 정화 킬수 0 · 도감 0 (kill() 미호출)
          e.dead = true;
          this.sancVanish += 1;
          this.burst(e.x, e.y, '#FFF59D', 6);
          if (this.sancVanish % 4 === 1) this.fx.push({ kind: 'text', x: e.x, y: e.y - 14, text: '소멸', color: '#FFF3C4', size: 11, life: 0.6, max: 0.6 });
        }
        break;
      }
    }
  }
  /** v4.5 성소 경계 불 k번 위치 (등간격 5개, 12시 방향부터) */
  private fireAngle(sc: Sanctuary, k: number) { return -Math.PI / 2 + (k / SANCTUARY.fires) * TAU + sc.phase * 0.08; }
  /** v4.4 Fly-to-HUD: 이번 프레임 흡수분을 최대 6개 아이콘으로 묶어 전달 */
  private flushFly() {
    if (!this.flyQ.length) return;
    const q = this.flyQ;
    this.flyQ = [];
    if (!this.cb.onFly) return;
    const sx = this.player.x - this.cam.x, sy = this.player.y - this.cam.y - 8;
    const kinds: FlyItem['kind'][] = ['gold', 'seed', 'frag'];
    const groups = kinds.map((k) => ({ k, items: q.filter((i) => i.kind === k) })).filter((g) => g.items.length > 0);
    const total = q.length;
    const out: FlyItem[] = [];
    if (total < 5) {
      for (const i of q) out.push({ kind: i.kind, x: sx, y: sy, value: i.value, count: 1, pid: i.pid });
    } else {
      // 5개 이상 동시 흡수: 종류별 최소 1개 · 총 6개 이하로 묶고 합산 값 전달
      let slots = 6;
      groups.forEach((g, gi) => {
        const left = groups.length - gi - 1;
        const share = Math.max(1, Math.min(slots - left, Math.round((g.items.length / total) * 6)));
        slots -= share;
        const sum = g.items.reduce((a, b) => a + b.value, 0);
        for (let j = 0; j < share; j++) {
          out.push({ kind: g.k, x: sx + rand(-10, 10), y: sy + rand(-8, 8), value: sum / share, count: j === 0 ? g.items.length : 0, pid: g.items[0].pid });
        }
      });
    }
    this.cb.onFly(out);
  }
  get sanctuaryStats() { return { vanish: this.sancVanish, bounce: this.sancBounce, heal: Math.round(this.sancHeal), peace: !!this.peace, clock: this.clock, sancs: this.sancs.map((s) => ({ idx: s.idx, fires: s.fires, cd: s.cd, inside: s.inside, x: s.x, y: s.y, r: s.r })) }; }

  private updateLoot(dt: number) {
    const p = this.player;
    const magnet = SURVIVOR.magnetBase * p.magnetMult;
    for (const pk of this.pickups) {
      if (pk.dead) continue;
      pk.t += dt;
      const dx = p.x - pk.x, dy = p.y - pk.y, d = Math.hypot(dx, dy) || 1;
      if (!pk.attracted && pk.t > 0.25 && (d < magnet || (pk.kind === 'frag' && d < magnet * 2.5))) {
        pk.attracted = true;
        const s = Math.random() < 0.5 ? 1 : -1;
        pk.vx = (-dy / d) * 180 * s - (dx / d) * 60;
        pk.vy = (dx / d) * 180 * s - (dy / d) * 60;
      }
      if (pk.attracted) {
        const acc = 2200;
        pk.vx += (dx / d) * acc * dt; pk.vy += (dy / d) * acc * dt;
        const damp = Math.exp(-3 * dt);
        pk.vx *= damp; pk.vy *= damp;
      } else {
        const damp = Math.exp(-5 * dt);
        pk.vx *= damp; pk.vy *= damp;
      }
      pk.x += pk.vx * dt; pk.y += pk.vy * dt;
      if (pk.attracted && d < p.r + 6) this.collect(pk);
    }
  }
  private collect(pk: Pickup) {
    pk.dead = true;
    if (pk.kind === 'bio') { this.bio += pk.value; sfx.pickup(); }
    else if (pk.kind === 'seed') {
      this.gain('seeds', 1); sfx.seed();
      this.lootText('p1', 1, (v) => `+${v} P1 재료`, '#B9F6A0', 12, -30);
      this.flyQ.push({ kind: 'seed', value: 1 });
    } else if (pk.kind === 'frag' && pk.pid) {
      this.gainFrag(pk.pid, 1); sfx.seed();
      this.fragText(pk.pid, 1);
      this.flyQ.push({ kind: 'frag', value: 1, pid: pk.pid });
    } else {
      // v4.4 아담 스미스(자원 파밍): Gold 획득 +20%
      const base = pk.value * (this.inSquad('adam_smith') ? 1 + ROLE_EFFECTS.smithGold : 1);
      const v = base * (this.overtime > 0 ? this.rewardMult() : 1);
      this.gain('gold', base); sfx.pickup();
      this.lootText('gold', v, (n) => `+${Math.round(n)} Gold`, '#FFD54F', 13, -46);
      this.flyQ.push({ kind: 'gold', value: v });
    }
  }
  /** v4.3 획득 플로팅 텍스트 — 짧은 시간 내 같은 종류는 합산해 한 줄로 */
  private lootText(key: string, add: number, fmt: (v: number) => string, color: string, size: number, dy: number) {
    const cur = this.lootTxt[key];
    const p = this.player;
    if (cur && cur.fx.life > 0.25 && this.fx.includes(cur.fx)) {
      cur.v += add;
      cur.fx.text = fmt(cur.v);
      cur.fx.life = cur.fx.max;
      cur.fx.x = p.x; cur.fx.y = p.y + dy;
      cur.fx.size = Math.min(size + 6, size + Math.log2(1 + cur.v));
      return;
    }
    const fx: Fx & { kind: 'text' } = { kind: 'text', x: p.x, y: p.y + dy, text: fmt(add), color, size, life: 0.9, max: 0.9 };
    this.fx.push(fx);
    this.lootTxt[key] = { fx, v: add };
  }
  private fragText(pid: string, n: number) {
    this.lootText(`frag:${pid}`, n, (v) => `+${v} ${PROSPECTOR_MAP[pid]?.name_ko ?? ''} 조각`, '#D7A6FF', 13, -60);
    this.burst(this.player.x, this.player.y - 20, '#B388FF', 10);
  }

  private updateFx(dt: number) {
    const keep: Fx[] = [];
    for (const f of this.fx) {
      f.life -= dt;
      if (f.kind === 'particle') { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; }
      if (f.kind === 'text') f.y -= 34 * dt;
      if (f.life > 0) keep.push(f);
    }
    this.fx = keep.length > 600 ? keep.slice(-600) : keep;
  }

  // ───────────────────────── render ─────────────────────────
  private dimA(dim?: boolean) { return dim ? (this.fxMinimal ? 0.15 : 0.4) : 1; }

  private render() {
    const c = this.ctx;
    const p = this.player;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#8C6A52';
    c.fillRect(0, 0, this.w, this.h);

    this.cam.x = Math.min(Math.max(p.x - this.w / 2, 0), this.worldPx - this.w);
    this.cam.y = Math.min(Math.max(p.y - this.h / 2, 0), this.worldPx - this.h);
    const sx = this.shake > 0 ? rand(-this.shake, this.shake) : 0;
    const sy = this.shake > 0 ? rand(-this.shake, this.shake) : 0;
    c.save();
    c.translate(-this.cam.x + sx, -this.cam.y + sy);

    this.drawTiles(c);
    this.drawWets(c);
    this.drawSanctuaries(c);
    this.drawPads(c);
    this.drawSpotsAndChests(c);
    this.drawFog(c);
    for (const z of this.zones) {
      c.globalAlpha = 0.35 * (z.life / z.maxLife) * this.dimA(z.dim);
      c.fillStyle = z.color;
      c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    this.drawTree(c);
    this.drawGates(c);
    this.drawStrikesTelegraph(c);
    this.drawPickups(c);
    this.drawEnemies(c);
    this.drawEShots(c);
    this.drawProjectiles(c);
    this.drawWeaponsAround(c);
    this.drawTurrets(c);
    this.drawSquad(c);
    this.drawWaves(c);
    this.drawFx(c);
    c.restore();

    // screen space
    if (this.joy.active) {
      c.globalAlpha = 0.28;
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(this.joy.ox, this.joy.oy, 50, 0, TAU); c.fill();
      c.globalAlpha = 0.6;
      const jx = this.joy.x - this.joy.ox, jy = this.joy.y - this.joy.oy, d = Math.hypot(jx, jy), m = Math.min(1, 50 / (d || 1));
      c.beginPath(); c.arc(this.joy.ox + jx * m, this.joy.oy + jy * m, 22, 0, TAU); c.fill();
      c.globalAlpha = 1;
    }
    this.drawMinimap(c);
    if (this.banner) {
      const b = this.banner;
      const a = Math.min(1, b.life * 2, (b.max - b.life) * 6);
      c.globalAlpha = a;
      c.fillStyle = 'rgba(0,0,0,.55)';
      const y = this.h * 0.3;
      c.fillRect(0, y - 26, this.w, 50);
      c.textAlign = 'center';
      c.font = '900 18px sans-serif'; c.fillStyle = b.color; c.fillText(b.text, this.w / 2, y);
      c.font = '600 11px sans-serif'; c.fillStyle = '#E0E0E0'; c.fillText(b.sub, this.w / 2, y + 17);
      c.globalAlpha = 1;
    }
    const hpR = p.hp / p.maxHp;
    if (hpR < 0.35 && !this.ended) {
      const g = c.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.3, this.w / 2, this.h / 2, this.h * 0.7);
      g.addColorStop(0, 'rgba(255,0,0,0)');
      g.addColorStop(1, `rgba(200,20,20,${0.35 + 0.15 * Math.sin(performance.now() / 150)})`);
      c.fillStyle = g; c.fillRect(0, 0, this.w, this.h);
    }
    if (this.flashScreen > 0) {
      c.fillStyle = `rgba(255,230,140,${this.flashScreen * 0.6})`;
      c.fillRect(0, 0, this.w, this.h);
    }
  }

  /** v4.2 타일 톤: 황토/베이지 흙바닥 + 밝은 곡선 오솔길 + 둥근 회백색 바위 + 흙점·풀포기 (정화 시 이끼·풀 복원) */
  private drawTiles(c: CanvasRenderingContext2D) {
    const tx0 = Math.max(0, Math.floor(this.cam.x / TS) - 1), ty0 = Math.max(0, Math.floor(this.cam.y / TS) - 1);
    const tx1 = Math.min(this.W - 1, Math.ceil((this.cam.x + this.w) / TS) + 1), ty1 = Math.min(this.W - 1, Math.ceil((this.cam.y + this.h) / TS) + 1);
    const [cr, cg, cb] = CLASSES[this.cls].groundRgb;
    const grassBase = this.forest.grass;
    const now = this.t;
    const W = this.W;
    // 1패스: 바닥 (구획 정화 여부에 따라 건조 황토 ↔ 복원 연녹)
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const v = this.tiles[ty * W + tx];
        const x = tx * TS, y = ty * TS;
        const hsh = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        const jit = (hsh % 7) - 3;
        const sec = sectorIdx(Math.floor(tx / S), Math.floor(ty / S));
        const restored = this.cleared.has(sec);
        if (v === T.GROUND || v === T.GATE || v === T.CLIFF || v === T.WALL) {
          // 황토 흙바닥 (체급별 미세 톤) / 정화 구획은 연녹 이끼 톤으로 블렌드
          const k = restored ? 0.42 : 0;
          const r0 = 212 + (cr - 58) * 0.25, g0 = 174 + (cg - 88) * 0.25, b0 = 148 + (cb - 50) * 0.25;
          const r = r0 * (1 - k) + 168 * k + jit, g = g0 * (1 - k) + 196 * k + jit, b = b0 * (1 - k) + 132 * k + jit;
          c.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
          c.fillRect(x, y, TS + 1, TS + 1);
        }
        switch (v) {
          case T.CLIFF: {
            // 우회 언덕: 테라스형 단차
            c.fillStyle = '#B07D5B'; c.fillRect(x, y + 6, TS + 1, TS - 6);
            c.fillStyle = '#C9946E'; c.fillRect(x, y, TS + 1, 9);
            c.fillStyle = 'rgba(90,50,30,.25)'; c.fillRect(x, y + TS - 5, TS + 1, 5);
            c.strokeStyle = 'rgba(120,70,40,.35)'; c.lineWidth = 2; c.lineCap = 'round';
            c.beginPath(); c.moveTo(x + 8, y + 20); c.quadraticCurveTo(x + 14, y + 17, x + 20, y + 20); c.moveTo(x + 24, y + 29); c.quadraticCurveTo(x + 30, y + 26, x + 35, y + 29); c.stroke();
            break;
          }
          case T.WATER: {
            c.fillStyle = '#6FB3C4'; c.fillRect(x, y, TS + 1, TS + 1);
            c.strokeStyle = 'rgba(230,248,250,.55)'; c.lineWidth = 2; c.lineCap = 'round';
            const o = Math.sin(now * 2 + tx * 0.7 + ty) * 3;
            c.beginPath(); c.moveTo(x + 6 + (hsh % 6), y + 14 + o); c.quadraticCurveTo(x + 13, y + 10 + o, x + 20, y + 14 + o); c.stroke();
            if (hsh % 3 === 0) { c.beginPath(); c.moveTo(x + 18, y + 30 - o); c.quadraticCurveTo(x + 25, y + 26 - o, x + 32, y + 30 - o); c.stroke(); }
            break;
          }
          case T.SHALLOW: {
            c.fillStyle = '#A8D5D3'; c.fillRect(x, y, TS + 1, TS + 1);
            c.fillStyle = '#EFE6DC';
            c.beginPath(); c.arc(x + 10 + (hsh % 8), y + 12, 4, 0, TAU); c.arc(x + 27, y + 26 + (hsh % 6), 5, 0, TAU); c.fill();
            c.fillStyle = 'rgba(160,130,110,.35)';
            c.beginPath(); c.arc(x + 10 + (hsh % 8), y + 14, 4, 0, Math.PI); c.fill();
            break;
          }
          case T.FIRE: {
            c.fillStyle = '#8A4A2E'; c.fillRect(x, y, TS + 1, TS + 1);
            c.fillStyle = 'rgba(60,25,15,.35)'; c.beginPath(); c.arc(x + 12, y + 28, 7, 0, TAU); c.arc(x + 30, y + 14, 5, 0, TAU); c.fill();
            const fl = 0.5 + 0.5 * Math.sin(now * 9 + hsh);
            c.fillStyle = `rgba(255,${120 + fl * 70},50,${0.55 + fl * 0.3})`;
            c.beginPath(); c.moveTo(x + 10, y + 34); c.quadraticCurveTo(x + 14, y + 10 - fl * 6, x + 20, y + 20); c.quadraticCurveTo(x + 26, y + 6 - fl * 4, x + 30, y + 34); c.closePath(); c.fill();
            c.fillStyle = 'rgba(255,230,120,.8)'; c.beginPath(); c.ellipse(x + 20, y + 30, 4, 6 + fl * 2, 0, 0, TAU); c.fill();
            break;
          }
          case T.CAMP: {
            c.fillStyle = '#8C6A52'; c.fillRect(x, y, TS + 1, TS + 1);
            c.fillStyle = '#5C4434';
            for (let k = 0; k < 3; k++) c.fillRect(x + 3, y + 5 + k * 11, TS - 6, 7);
            c.fillStyle = '#F5C542'; c.beginPath(); c.moveTo(x + TS - 12, y + 3); c.lineTo(x + TS - 3, y + 3); c.lineTo(x + TS - 7.5, y + 11); c.fill();
            break;
          }
        }
      }
    }
    // 2패스: 밝은 곡선 오솔길 (통로·광장) — 원형 스탬프로 부드러운 가장자리
    c.fillStyle = '#F0DFD2';
    c.beginPath();
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (!this.paths[ty * W + tx] || this.tiles[ty * W + tx] === T.GATE) continue;
      const wob = Math.sin(tx * 0.9 + ty * 0.45) * 5 + Math.cos(ty * 0.8) * 4;
      const cx = tx * TS + TS / 2 + wob * 0.6, cy = ty * TS + TS / 2 + Math.sin(tx * 0.5) * 3;
      c.moveTo(cx + TS * 0.74, cy);
      c.arc(cx, cy, TS * 0.74, 0, TAU);
    }
    c.fill();
    // 3패스: 디테일 (흙점 · 풀포기 · 이끼 · 바위)
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const v = this.tiles[ty * W + tx];
        const x = tx * TS, y = ty * TS;
        const hsh = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        const restored = this.cleared.has(sectorIdx(Math.floor(tx / S), Math.floor(ty / S)));
        const onPath = this.paths[ty * W + tx] === 1;
        if (v === T.GROUND) {
          // 흙점 (짙은 갈색 · 밝은 조약돌)
          if (hsh % 4 === 0) { c.fillStyle = hsh % 8 === 0 ? '#7B3F14' : '#A86A45'; c.beginPath(); c.arc(x + (hsh % 31) + 4, y + ((hsh >> 6) % 31) + 4, 2 + (hsh % 3), 0, TAU); c.fill(); }
          if (hsh % 9 === 1) { c.fillStyle = '#F4EAE1'; c.fillRect(x + ((hsh >> 3) % 30) + 4, y + ((hsh >> 8) % 28) + 6, 4, 4); }
          if (hsh % 11 === 2 && !onPath) { c.fillStyle = '#A86A45'; c.beginPath(); c.arc(x + 20, y + 26, 6, Math.PI, 0); c.fill(); }
          // 풀포기: 정화(복원) 구획은 많고 연녹, 미정화는 드문 마른 풀
          const tuft = restored ? hsh % 3 === 0 : (hsh % 13 === 0 || (grassBase > 0.6 && hsh % 9 === 0));
          if (tuft && !onPath) this.drawTuft(c, x + (hsh % 26) + 7, y + ((hsh >> 5) % 22) + 16, restored ? (hsh % 2 ? '#5FC495' : '#8FC453') : '#9C8A4A', restored ? 1 : 0.8);
          if (restored && hsh % 5 === 1) { c.fillStyle = 'rgba(150,205,120,.45)'; c.beginPath(); c.ellipse(x + 20, y + 22, 13, 8, (hsh % 6) * 0.5, 0, TAU); c.fill(); }
        } else if (v === T.WALL) {
          // 둥근 회백색 바위·조약돌 무더기
          const bx = x + TS / 2 + ((hsh % 7) - 3) * 1.5, by = y + TS / 2 + (((hsh >> 4) % 7) - 3);
          const r = TS * (0.42 + (hsh % 5) * 0.03);
          c.fillStyle = 'rgba(120,80,55,.28)'; c.beginPath(); c.ellipse(bx + 3, by + r * 0.55, r * 1.02, r * 0.45, 0, 0, TAU); c.fill();
          c.fillStyle = hsh % 3 === 0 ? '#D9CFC4' : '#E8E0D6'; c.beginPath(); c.arc(bx, by, r, 0, TAU); c.fill();
          c.fillStyle = 'rgba(150,130,115,.35)'; c.beginPath(); c.arc(bx + r * 0.25, by + r * 0.25, r * 0.72, 0, TAU); c.fill();
          c.fillStyle = '#F6F1EB'; c.beginPath(); c.arc(bx - r * 0.3, by - r * 0.32, r * 0.28, 0, TAU); c.fill();
          if (hsh % 4 === 0) { c.fillStyle = '#E3D9CE'; c.beginPath(); c.arc(x + 6, y + TS - 6, 6, 0, TAU); c.fill(); }
          if (restored && hsh % 3 === 1) { c.fillStyle = 'rgba(120,190,110,.7)'; c.beginPath(); c.ellipse(bx - r * 0.2, by - r * 0.7, r * 0.5, r * 0.22, -0.3, 0, TAU); c.fill(); }
        }
      }
    }
  }
  private drawTuft(c: CanvasRenderingContext2D, x: number, y: number, color: string, scale: number) {
    c.strokeStyle = color; c.lineWidth = 2.4 * scale; c.lineCap = 'round';
    c.beginPath();
    for (let i = -2; i <= 2; i++) { c.moveTo(x, y); c.quadraticCurveTo(x + i * 3 * scale, y - 7 * scale, x + i * 4.5 * scale, y - (11 - Math.abs(i) * 2) * scale); }
    c.stroke();
  }
  private drawFog(c: CanvasRenderingContext2D) {
    const c0 = Math.max(0, Math.floor(this.cam.x / SPX)), c1 = Math.min(MAP.cols - 1, Math.floor((this.cam.x + this.w) / SPX));
    const r0 = Math.max(0, Math.floor(this.cam.y / SPX)), r1 = Math.min(MAP.rows - 1, Math.floor((this.cam.y + this.h) / SPX));
    for (let r = r0; r <= r1; r++) for (let col = c0; col <= c1; col++) {
      const idx = sectorIdx(col, r);
      if (this.visited.has(idx) || this.cleared.has(idx)) continue;
      c.fillStyle = 'rgba(58,38,26,.74)';
      c.fillRect(col * SPX, r * SPX, SPX, SPX);
      c.fillStyle = 'rgba(255,240,225,.22)'; c.font = '900 40px sans-serif'; c.textAlign = 'center';
      c.fillText('?', col * SPX + SPX / 2, r * SPX + SPX / 2);
    }
  }
  /** 식물 이미지 원형 클리핑 + Phase 글로우 링 */
  private drawPlantDisc(c: CanvasRenderingContext2D, art: PlantAsset | null, x: number, y: number, r: number, ring: string, glow: number, alpha = 1) {
    const rec = art ? this.plantImg(art) : null;
    c.save();
    c.globalAlpha = alpha;
    if (glow > 0 && !this.fxMinimal) { c.shadowColor = ring; c.shadowBlur = glow; }
    c.fillStyle = '#F4EBDD';
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.shadowBlur = 0;
    c.clip();
    if (rec?.ok) {
      const iw = rec.img.naturalWidth || 1, ih = rec.img.naturalHeight || 1, sc = (r * 2) / Math.min(iw, ih);
      c.drawImage(rec.img, x - (iw * sc) / 2, y - (ih * sc) / 2, iw * sc, ih * sc);
    } else {
      c.fillStyle = ring; c.font = `${Math.round(r)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('🌿', x, y); c.textBaseline = 'alphabetic';
    }
    c.restore();
    c.save(); c.globalAlpha = alpha;
    c.strokeStyle = ring; c.lineWidth = Math.max(2, r * 0.16);
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
    c.restore();
  }
  /** v4.3 비·물 공격 복원 지면: 젖은 짙은 갈색 → 0.5초 후 연초록 이끼·풀포기 (런 끝까지 유지) */
  private drawWets(c: CanvasRenderingContext2D) {
    const cx = this.cam.x, cy = this.cam.y;
    for (const w of this.wets) {
      if (w.x < cx - w.r || w.x > cx + this.w + w.r || w.y < cy - w.r || w.y > cy + this.h + w.r) continue;
      const g = Math.min(1, Math.max(0, (w.age - 0.5) / 0.6)); // 녹화 진행
      // 젖은 흙
      c.globalAlpha = 0.55 * (1 - g * 0.55);
      c.fillStyle = '#4A3426';
      c.beginPath(); c.ellipse(w.x, w.y, w.r, w.r * 0.82, 0, 0, TAU); c.fill();
      if (g > 0) {
        const gr = c.createRadialGradient(w.x, w.y, w.r * 0.1, w.x, w.y, w.r);
        gr.addColorStop(0, `rgba(124,190,84,${0.62 * g})`);
        gr.addColorStop(0.75, `rgba(108,170,72,${0.45 * g})`);
        gr.addColorStop(1, 'rgba(108,170,72,0)');
        c.globalAlpha = 1;
        c.fillStyle = gr;
        c.beginPath(); c.ellipse(w.x, w.y, w.r, w.r * 0.82, 0, 0, TAU); c.fill();
        // 이끼 점 · 풀포기 (패치마다 고정 배치)
        const n = Math.min(9, 3 + Math.floor(w.r / 12));
        for (let i = 0; i < n; i++) {
          const a = (w.seed + i * 2.399) % TAU, d = ((w.seed * (i + 3)) % 1000) / 1000 * w.r * 0.75;
          const x = w.x + Math.cos(a) * d, y = w.y + Math.sin(a) * d * 0.8;
          c.globalAlpha = g;
          if (i % 3 === 0) { c.fillStyle = '#8FD16A'; c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill(); }
          else this.drawTuft(c, x, y, i % 2 ? '#6DB352' : '#A5D86E', 0.55 + 0.45 * g);
        }
      }
    }
    c.globalAlpha = 1;
  }
  /** v4.3 P2 포자 군락: 실제 식물 이미지 + 링 · 4초 에메랄드 펄스 */
  /** v4.4 고목 성소: 고목 이미지 + 부드러운 황금/연녹 경계 파동 */
  private drawSanctuaries(c: CanvasRenderingContext2D) {
    for (const sc of this.sancs) {
      if (Math.abs(sc.x - this.cam.x - this.w / 2) > this.w / 2 + sc.r + 80 || Math.abs(sc.y - this.cam.y - this.h / 2) > this.h / 2 + sc.r + 80) continue;
      const on = this.peace === sc;
      if (sc.cd > 0) { this.drawSanctuaryOff(c, sc); continue; }
      const g = c.createRadialGradient(sc.x, sc.y, sc.r * 0.2, sc.x, sc.y, sc.r);
      g.addColorStop(0, on ? 'rgba(255,236,150,.55)' : 'rgba(255,236,150,.38)');
      g.addColorStop(0.7, 'rgba(170,230,140,.28)');
      g.addColorStop(1, 'rgba(170,230,140,.08)');
      c.fillStyle = g;
      c.beginPath(); c.arc(sc.x, sc.y, sc.r, 0, TAU); c.fill();
      // 경계 파동 (안쪽 → 바깥 2겹)
      for (let k = 0; k < 2; k++) {
        const ph = ((sc.phase * 0.6 + k * 0.5) % 1);
        c.globalAlpha = (1 - ph) * 0.55;
        c.strokeStyle = k ? '#B9F6A0' : '#FFD54F';
        c.lineWidth = 2;
        c.beginPath(); c.arc(sc.x, sc.y, sc.r * (0.85 + ph * 0.3), 0, TAU); c.stroke();
      }
      c.globalAlpha = 0.9;
      c.strokeStyle = '#FFE082'; c.lineWidth = 2.5; c.setLineDash([7, 5]);
      c.beginPath(); c.arc(sc.x, sc.y, sc.r, 0, TAU); c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
      // 고목 이미지 (최대 3그루)
      sc.arts.forEach((a, i) => {
        const n = sc.arts.length;
        const ox = n === 1 ? 0 : (i - (n - 1) / 2) * sc.r * 0.55;
        const rec = a ? this.plantImg(a) : null;
        const size = sc.r * (i === Math.floor(n / 2) ? 1.35 : 1.0);
        if (rec?.ok) {
          c.save();
          c.shadowColor = '#FFE082'; c.shadowBlur = 14;
          if (a!.cutout) c.drawImage(rec.img, sc.x + ox - size / 2, sc.y - size * 0.85, size, size);
          else { c.beginPath(); c.arc(sc.x + ox, sc.y - size * 0.35, size * 0.42, 0, TAU); c.clip(); c.drawImage(rec.img, sc.x + ox - size * 0.42, sc.y - size * 0.77, size * 0.84, size * 0.84); }
          c.restore();
        } else {
          c.fillStyle = '#5A3B20'; c.fillRect(sc.x + ox - 3, sc.y - 18, 6, 18);
          c.fillStyle = PHASE_HEX.P4; c.beginPath(); c.arc(sc.x + ox, sc.y - 26, 14, 0, TAU); c.fill();
        }
      });
      this.drawFires(c, sc);
      c.textAlign = 'center';
      c.font = '800 11px sans-serif';
      c.fillStyle = 'rgba(0,0,0,.55)';
      const label = sc.owner ? `공용 성소 · ${sc.owner}` : `고목 성소 · ${sc.trees}그루`;
      const tw = c.measureText(label).width + 10;
      c.fillRect(sc.x - tw / 2, sc.y + sc.r + 4, tw, 15);
      c.fillStyle = on ? '#FFF59D' : '#FFE082';
      c.fillText(label, sc.x, sc.y + sc.r + 15);
      if (on) {
        c.font = '900 12px sans-serif'; c.fillStyle = '#FFFDE7';
        c.fillText('🕊 ⏸ 시간 정지', this.player.x, this.player.y - 30);
      }
    }
  }
  /** v4.5 성소 경계 불(반딧불 오브) 5개 — 켜짐: 황금 글로우 · 꺼짐: 어두운 심지 */
  private drawFires(c: CanvasRenderingContext2D, sc: Sanctuary) {
    for (let k = 0; k < SANCTUARY.fires; k++) {
      const a = this.fireAngle(sc, k);
      const x = sc.x + Math.cos(a) * sc.r, y = sc.y + Math.sin(a) * sc.r;
      const lit = k < sc.fires;
      if (lit) {
        const fl = 0.75 + 0.25 * Math.sin(sc.phase * 7 + k * 1.7);
        const g = c.createRadialGradient(x, y, 0, x, y, 11);
        g.addColorStop(0, `rgba(255,250,200,${fl})`); g.addColorStop(0.45, `rgba(255,213,79,${0.7 * fl})`); g.addColorStop(1, 'rgba(255,213,79,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, 11, 0, TAU); c.fill();
        c.fillStyle = '#FFFDE7'; c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill();
      } else {
        c.fillStyle = 'rgba(40,40,40,.7)'; c.beginPath(); c.arc(x, y, 3.6, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(200,200,200,.45)'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 3.6, 0, TAU); c.stroke();
      }
    }
  }
  /** v4.5 비활성 성소: 회색 링 + 바닥 원형 재충전 링 + 남은 초 */
  private drawSanctuaryOff(c: CanvasRenderingContext2D, sc: Sanctuary) {
    c.fillStyle = 'rgba(120,130,135,.18)';
    c.beginPath(); c.arc(sc.x, sc.y, sc.r, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(176,190,197,.75)'; c.lineWidth = 2; c.setLineDash([5, 6]);
    c.beginPath(); c.arc(sc.x, sc.y, sc.r, 0, TAU); c.stroke(); c.setLineDash([]);
    // 재충전 링 (바닥)
    const prog = 1 - sc.cd / SANCTUARY.cooldown;
    c.strokeStyle = 'rgba(255,224,130,.55)'; c.lineWidth = 3;
    c.beginPath(); c.arc(sc.x, sc.y, sc.r * 0.42, -Math.PI / 2, -Math.PI / 2 + prog * TAU); c.stroke();
    c.globalAlpha = 0.45;
    sc.arts.forEach((a, i) => {
      const n = sc.arts.length, ox = n === 1 ? 0 : (i - (n - 1) / 2) * sc.r * 0.55, size = sc.r;
      const rec = a ? this.plantImg(a) : null;
      if (rec?.ok && a!.cutout) c.drawImage(rec.img, sc.x + ox - size / 2, sc.y - size * 0.85, size, size);
    });
    c.globalAlpha = 1;
    this.drawFires(c, sc);
    c.textAlign = 'center'; c.font = '800 10px sans-serif'; c.fillStyle = '#ECEFF1';
    c.fillText(`${Math.ceil(sc.cd)}s`, sc.x, sc.y + 4);
  }

  private drawPads(c: CanvasRenderingContext2D) {
    const F = SURVIVOR.forest;
    for (const pad of this.pads) {
      const g = c.createRadialGradient(pad.x, pad.y, 4, pad.x, pad.y, pad.r);
      g.addColorStop(0, 'rgba(46,204,113,.38)'); g.addColorStop(1, 'rgba(46,204,113,.06)');
      c.fillStyle = g;
      c.beginPath(); c.arc(pad.x, pad.y, pad.r, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(46,204,113,.7)'; c.setLineDash([6, 6]); c.lineWidth = 2;
      c.beginPath(); c.arc(pad.x, pad.y, pad.r, 0, TAU); c.stroke(); c.setLineDash([]);
      // 다음 펄스 충전 호
      const k = 1 - pad.pulse / F.padPulse;
      c.strokeStyle = 'rgba(80,227,164,.9)'; c.lineWidth = 3;
      c.beginPath(); c.arc(pad.x, pad.y, pad.r - 4, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke();
      this.drawPlantDisc(c, pad.art, pad.x, pad.y, 17, PHASE_HEX.P2, 12, 0.97);
      this.drawStartPulse(c, pad.x, pad.y, '#2ECC71');
    }
    // 슬러지 오염 웅덩이
    for (const q of this.pools) {
      const k = q.life / q.max;
      c.globalAlpha = 0.25 + 0.45 * k;
      c.fillStyle = '#2F4F3A';
      c.beginPath(); c.ellipse(q.x, q.y, q.r, q.r * 0.7, 0, 0, TAU); c.fill();
      c.fillStyle = '#4E7A52';
      c.beginPath(); c.arc(q.x - q.r * 0.3, q.y - 4, 5, 0, TAU); c.arc(q.x + q.r * 0.35, q.y + 6, 4, 0, TAU); c.fill();
      c.globalAlpha = 1;
    }
  }
  private drawSpotsAndChests(c: CanvasRenderingContext2D) {
    const inView = (x: number, y: number) => x > this.cam.x - 60 && x < this.cam.x + this.w + 60 && y > this.cam.y - 60 && y < this.cam.y + this.h + 60;
    for (const s of this.spots) {
      if (!inView(s.x, s.y)) continue;
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 4);
      c.globalAlpha = s.used ? 0.25 : 1;
      c.strokeStyle = '#9BFFE0'; c.lineWidth = 3;
      c.beginPath(); c.arc(s.x, s.y, 20 + pulse * 5, 0, TAU); c.stroke();
      c.fillStyle = 'rgba(155,255,224,.25)'; c.beginPath(); c.arc(s.x, s.y, 18, 0, TAU); c.fill();
      c.fillStyle = '#fff'; c.font = '900 16px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('✦', s.x, s.y); c.textBaseline = 'alphabetic';
      if (!s.used) { c.font = '800 10px sans-serif'; c.lineWidth = 3; c.strokeStyle = 'rgba(40,25,15,.85)'; c.strokeText('위인 합류', s.x, s.y - 28); c.fillStyle = '#9BFFE0'; c.fillText('위인 합류', s.x, s.y - 28); }
      c.globalAlpha = 1;
    }
    const p = this.player;
    for (const ch of this.chests) {
      if (ch.opened || !inView(ch.x, ch.y)) continue;
      if (ch.pulling) {
        c.strokeStyle = '#7CB342'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(p.x, p.y);
        c.quadraticCurveTo((p.x + ch.x) / 2 + Math.sin(this.t * 20) * 14, (p.y + ch.y) / 2, ch.x, ch.y); c.stroke();
      }
      const gold = ch.kind === 'golden';
      c.save();
      c.shadowColor = gold ? '#FFD54F' : '#9BFFE0'; c.shadowBlur = 14 + Math.sin(this.t * 5) * 6;
      c.fillStyle = gold ? '#C49A1A' : '#4E6E8E';
      c.fillRect(ch.x - 13, ch.y - 9, 26, 18);
      c.restore();
      c.fillStyle = gold ? '#FFE082' : '#B2EBF2'; c.fillRect(ch.x - 13, ch.y - 9, 26, 5);
      c.fillStyle = '#3E2723'; c.fillRect(ch.x - 2, ch.y - 3, 4, 6);
      c.font = '800 10px sans-serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(40,25,15,.85)';
      c.strokeText(gold ? '황금 양분' : '위인 조각', ch.x, ch.y - 15);
      c.fillStyle = gold ? '#FFD54F' : '#9BFFE0';
      c.fillText(gold ? '황금 양분' : '위인 조각', ch.x, ch.y - 15);
    }
  }
  private drawGates(c: CanvasRenderingContext2D) {
    for (const g of this.gates) {
      if (g.dead || !g.gate) continue;
      if (Math.abs(g.x - this.cam.x - this.w / 2) > this.w / 2 + 120 || Math.abs(g.y - this.cam.y - this.h / 2) > this.h / 2 + 120) continue;
      const len = MAP.gateWidth * TS, th = TS * 2;
      const w = g.gate.vertical ? len : th, h = g.gate.vertical ? th : len;
      const x = g.x - w / 2, y = g.y - h / 2;
      c.fillStyle = g.gate.sealed ? '#37474F' : '#6D4C2F';
      c.fillRect(x, y, w, h);
      c.strokeStyle = g.gate.sealed ? '#90A4AE' : '#3E2723'; c.lineWidth = 3;
      const n = 5;
      for (let i = 0; i <= n; i++) {
        c.beginPath();
        if (g.gate.vertical) { c.moveTo(x + (w * i) / n, y); c.lineTo(x + (w * i) / n, y + h); }
        else { c.moveTo(x, y + (h * i) / n); c.lineTo(x + w, y + (h * i) / n); }
        c.stroke();
      }
      c.strokeStyle = g.gate.sealed ? '#B0BEC5' : '#A1887F'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y + h); c.moveTo(x + w, y); c.lineTo(x, y + h); c.stroke();
      if (g.flash > 0) { c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(x, y, w, h); }
      c.textAlign = 'center';
      if (g.gate.sealed) {
        c.font = '900 20px sans-serif'; c.fillText('🔒', g.x, g.y + 7);
        c.font = '700 10px sans-serif'; c.fillStyle = '#ECEFF1'; c.fillText('관문 보스 격파 시 개방', g.x, g.y - 28);
      } else {
        const ratio = g.hp / g.maxHp;
        const regen = g.hp < g.maxHp && this.t - g.gate.lastHit >= SECTOR_RULES.gateRegenDelay;
        c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(g.x - 40, g.y - 36, 80, 8);
        c.fillStyle = POWER_COLOR[this.band]; c.fillRect(g.x - 40, g.y - 36, 80 * ratio, 8);
        c.fillStyle = 'rgba(255,255,255,.7)';
        for (const th of SECTOR_RULES.gateAlarms) c.fillRect(g.x - 40 + 80 * th - 1, g.y - 38, 2, 12);
        c.font = '800 10px sans-serif'; c.lineWidth = 3; c.strokeStyle = 'rgba(40,25,15,.85)';
        const label = regen ? `관문 ${Math.ceil(ratio * 100)}% · 장벽 복구 중` : `관문 ${Math.ceil(ratio * 100)}%`;
        c.strokeText(label, g.x, g.y - 41); c.fillStyle = regen ? '#A5F3B4' : '#FFE0B2'; c.fillText(label, g.x, g.y - 41);
        if (regen && !this.fxMinimal) { c.strokeStyle = 'rgba(165,243,180,.6)'; c.lineWidth = 2; c.strokeRect(x - 3, y - 3, w + 6, h + 6); }
      }
    }
  }
  /** 출격 직후 1초 위치 펄스 (내 숲 오브젝트 확인용) */
  private drawStartPulse(c: CanvasRenderingContext2D, x: number, y: number, color: string) {
    if (this.startPulse <= 0) return;
    const k = (this.startPulse % 0.6) / 0.6;
    c.globalAlpha = Math.min(1, this.startPulse) * k;
    c.strokeStyle = color; c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, 20 + (1 - k) * 40, 0, TAU); c.stroke();
    c.globalAlpha = 1;
  }
  private drawTree(c: CanvasRenderingContext2D) {
    if (this.forest.trees <= 0) return;
    const { x, y } = this.treePos;
    if (Math.abs(x - this.cam.x - this.w / 2) > this.w || Math.abs(y - this.cam.y - this.h / 2) > this.h) return;
    // P4 수호목 — 실제 P4 이미지 + 원형 충전 링 (가득 차면 충격파)
    const arts = this.treeArts;
    const main = arts[0] ? this.plantImg(arts[0]) : null;
    const charge = this.forest.shockInterval > 0 ? 1 - Math.max(0, this.shockTimer) / this.forest.shockInterval : 0;
    c.save();
    c.fillStyle = 'rgba(224,176,33,.16)';
    c.beginPath(); c.arc(x, y + 6, 62, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(60,40,10,.35)'; c.lineWidth = 6;
    c.beginPath(); c.arc(x, y + 6, 62, 0, TAU); c.stroke();
    c.strokeStyle = charge > 0.85 ? '#FFE082' : '#E0B021'; c.lineWidth = 5; c.lineCap = 'round';
    if (!this.fxMinimal) { c.shadowColor = '#FFD54F'; c.shadowBlur = charge > 0.85 ? 22 : 10; }
    c.beginPath(); c.arc(x, y + 6, 62, -Math.PI / 2, -Math.PI / 2 + TAU * charge); c.stroke();
    c.restore();
    if (main?.ok && arts[0]?.cutout) {
      const h = 108, w = (main.img.naturalWidth / Math.max(1, main.img.naturalHeight)) * h;
      c.drawImage(main.img, x - w / 2, y + 32 - h, w, h);
    } else if (arts[0]) {
      this.drawPlantDisc(c, arts[0], x, y - 12, 38, PHASE_HEX.P4, 18);
    } else {
      c.fillStyle = '#5A3B20'; c.fillRect(x - 7, y - 8, 14, 36);
      c.fillStyle = '#1A6B3C'; c.beginPath(); c.arc(x, y - 24, 36, 0, TAU); c.fill();
    }
    arts.slice(1).forEach((a, i) => this.drawPlantDisc(c, a, x + (i === 0 ? -56 : 56), y + 22, 13, PHASE_HEX.P4, 8));
    c.fillStyle = '#5C3A00'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center';
    c.lineWidth = 3; c.strokeStyle = 'rgba(255,248,230,.9)';
    const label = `수호목 ${Math.ceil(Math.max(0, this.shockTimer))}초`;
    c.strokeText(label, x, y + 84); c.fillText(label, x, y + 84);
    this.drawStartPulse(c, x, y, '#E0B021');
  }
  private drawTurrets(c: CanvasRenderingContext2D) {
    // P3 씨앗 터렛 — 뿌리내린 식물 이미지 + 링 · 사격 반동
    for (const tu of this.turrets) {
      if (Math.abs(tu.x - this.cam.x - this.w / 2) > this.w || Math.abs(tu.y - this.cam.y - this.h / 2) > this.h) continue;
      const kx = -Math.cos(tu.aim) * tu.kick * 4, ky = -Math.sin(tu.aim) * tu.kick * 4;
      // 뿌리
      c.strokeStyle = '#6D4C2F'; c.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        c.beginPath(); c.moveTo(tu.x, tu.y + 6); c.quadraticCurveTo(tu.x + Math.cos(a) * 14, tu.y + 12, tu.x + Math.cos(a) * 20, tu.y + 10 + Math.sin(a) * 6); c.stroke();
      }
      c.strokeStyle = this.turretBuff > 0 ? '#E06666' : '#D4E157'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(tu.x + kx, tu.y + ky); c.lineTo(tu.x + kx + Math.cos(tu.aim) * 20, tu.y + ky + Math.sin(tu.aim) * 20); c.stroke();
      this.drawPlantDisc(c, tu.art, tu.x + kx, tu.y + ky, 13, this.turretBuff > 0 ? '#E06666' : PHASE_HEX.P3, 8, 1);
      this.drawStartPulse(c, tu.x, tu.y, '#D4E157');
    }
    for (const f of this.turretFx) {
      c.globalAlpha = f.life / 0.6; c.strokeStyle = '#9CCC65'; c.lineWidth = 3;
      c.beginPath(); c.arc(f.x, f.y, 14 + (0.6 - f.life) * 40, 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
  }
  private drawStrikesTelegraph(c: CanvasRenderingContext2D) {
    for (const s of this.strikes) {
      const k = 1 - s.delay / s.total;
      const A = this.dimA(s.dim);
      if (s.kind === 'hand') {
        c.globalAlpha = A;
        c.fillStyle = `rgba(245,230,184,${0.15 + 0.25 * k})`;
        c.beginPath(); c.arc(s.x, s.y, s.r * (1.6 - 0.6 * k), 0, TAU); c.fill();
        c.font = `${28 + 30 * k}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('✋', s.x, s.y - 60 * (1 - k));
        c.textBaseline = 'alphabetic';
      } else if (s.kind === 'rain' || s.kind === 'mortar') {
        c.globalAlpha = A;
        c.strokeStyle = s.kind === 'rain' ? `rgba(94,184,255,${0.4 + 0.5 * k})` : `rgba(255,171,64,${0.4 + 0.5 * k})`;
        c.setLineDash([5, 4]); c.lineWidth = s.dim ? 1 : 2;
        c.beginPath(); c.arc(s.x, s.y, s.r * (1.4 - 0.4 * k), 0, TAU); c.stroke();
        c.setLineDash([]);
        if (s.kind === 'mortar') { c.fillStyle = '#5D4037'; c.beginPath(); c.arc(s.x, s.y - 140 * (1 - k), 6, 0, TAU); c.fill(); }
      } else {
        c.globalAlpha = A;
        c.fillStyle = 'rgba(141,110,70,.35)';
        c.beginPath(); c.ellipse(s.x, s.y, s.r, s.r * 0.5, 0, 0, TAU); c.fill();
      }
    }
    c.globalAlpha = 1;
  }
  private drawPickups(c: CanvasRenderingContext2D) {
    for (const pk of this.pickups) {
      if (pk.kind === 'bio') {
        c.fillStyle = 'rgba(105,240,130,.35)';
        c.beginPath(); c.arc(pk.x, pk.y, 6, 0, TAU); c.fill();
        c.fillStyle = '#69F082';
        c.beginPath(); c.arc(pk.x, pk.y, 3, 0, TAU); c.fill();
      } else if (pk.kind === 'seed') {
        // P1 기초 재료: 연초록 씨앗
        c.save(); c.translate(pk.x, pk.y); c.rotate(pk.t * 3);
        if (!this.fxMinimal) { c.shadowColor = '#B9F6A0'; c.shadowBlur = 8; }
        c.fillStyle = '#B9F6A0'; c.strokeStyle = '#4C8A2E'; c.lineWidth = 1.5;
        c.beginPath(); c.ellipse(0, 0, 6.5, 4.2, 0, 0, TAU); c.fill(); c.stroke();
        c.shadowBlur = 0; c.fillStyle = '#4C8A2E'; c.fillRect(-0.7, -3, 1.4, 6);
        c.restore();
      } else if (pk.kind === 'frag') {
        // 위인 조각: 보라색 퍼즐 크리스탈
        c.save(); c.translate(pk.x, pk.y - Math.sin(pk.t * 5) * 2); c.rotate(Math.sin(pk.t * 2) * 0.4);
        if (!this.fxMinimal) { c.shadowColor = '#B388FF'; c.shadowBlur = 14; }
        c.fillStyle = '#9C5CFF'; c.strokeStyle = '#F3E5FF'; c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(-7, -7); c.lineTo(-2, -7); c.arc(0, -7, 2.4, Math.PI, 0); c.lineTo(7, -7);
        c.lineTo(7, -2); c.arc(7, 0, 2.4, -Math.PI / 2, Math.PI / 2); c.lineTo(7, 7);
        c.lineTo(-7, 7); c.closePath(); c.fill(); c.stroke();
        c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.moveTo(-5, -5); c.lineTo(0, -5); c.lineTo(-5, 0); c.closePath(); c.fill();
        c.restore();
      } else {
        // Gold 동전
        const sq = Math.abs(Math.cos(pk.t * 6));
        c.fillStyle = '#FFD54F'; c.strokeStyle = '#B8860B'; c.lineWidth = 1.5;
        c.beginPath(); c.ellipse(pk.x, pk.y, 5.5 * (0.35 + 0.65 * sq), 5.5, 0, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = '#FFF8D0'; c.fillRect(pk.x - 1, pk.y - 3, 2, 2);
      }
    }
  }
  private drawEnemies(c: CanvasRenderingContext2D) {
    const barColor = POWER_COLOR[this.band];
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.x < this.cam.x - 60 || e.x > this.cam.x + this.w + 60 || e.y < this.cam.y - 60 || e.y > this.cam.y + this.h + 60) continue;
      c.save();
      c.translate(e.x, e.y);
      if (e.slowT > 0) { c.fillStyle = 'rgba(232,217,168,.35)'; c.beginPath(); c.arc(0, 0, e.r + 4, 0, TAU); c.fill(); }
      const padded = (e.padT ?? 0) > 0;
      switch (e.kind) {
        case 'pest': {
          // 외래 해충 군집: 작고 빠른 보라 삼각형 (진행 방향)
          const a = Math.atan2(p.y - e.y, p.x - e.x);
          c.rotate(a);
          c.fillStyle = '#8E5CD9'; c.strokeStyle = '#4A2C7A'; c.lineWidth = 1.5;
          c.beginPath(); c.moveTo(e.r + 3, 0); c.lineTo(-e.r, -e.r * 0.85); c.lineTo(-e.r * 0.55, 0); c.lineTo(-e.r, e.r * 0.85); c.closePath(); c.fill(); c.stroke();
          c.fillStyle = '#E0CCFF'; c.beginPath(); c.arc(e.r * 0.2, 0, 1.6, 0, TAU); c.fill();
          break;
        }
        case 'sludge': {
          // 폐수 슬러지: 검녹색 점액 원형 (출렁임)
          const wob = Math.sin(e.wob) * 1.6;
          c.fillStyle = '#2F4F3A';
          c.beginPath(); c.ellipse(0, 2, e.r + wob, e.r * 0.82 - wob * 0.5, 0, 0, TAU); c.fill();
          c.fillStyle = '#4E7A52'; c.beginPath(); c.arc(-4, -3, 4, 0, TAU); c.fill();
          c.fillStyle = '#9ACD8A'; c.beginPath(); c.arc(-5, -4, 1.6, 0, TAU); c.arc(4, -1, 1.3, 0, TAU); c.fill();
          c.fillStyle = '#2F4F3A'; c.beginPath(); c.arc(e.r * 0.7, e.r * 0.6 + wob, 3, 0, TAU); c.fill();
          break;
        }
        case 'spore': {
          // 포자 기생체: 주황색 가시 구체
          c.rotate(e.wob * 0.3);
          c.fillStyle = '#C2561A';
          c.beginPath();
          for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, rr = i % 2 ? e.r * 0.8 : e.r + 5; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
          c.closePath(); c.fill();
          c.fillStyle = '#FF8A2A'; c.beginPath(); c.arc(0, 0, e.r * 0.78, 0, TAU); c.fill();
          c.fillStyle = '#FFE0B2'; c.beginPath(); c.arc(-3, -3, 2.6, 0, TAU); c.fill();
          if (e.shotCd < 0.5) { c.strokeStyle = 'rgba(255,138,42,.8)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, e.r + 8 - e.shotCd * 8, 0, TAU); c.stroke(); }
          break;
        }
        case 'drone': {
          // 불법 벌목 드론: 금속 X자 프로펠러
          c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 6; c.shadowOffsetY = 8;
          c.strokeStyle = '#78909C'; c.lineWidth = 4; c.lineCap = 'round';
          c.beginPath(); c.moveTo(-e.r, -e.r); c.lineTo(e.r, e.r); c.moveTo(e.r, -e.r); c.lineTo(-e.r, e.r); c.stroke();
          c.shadowBlur = 0; c.shadowOffsetY = 0;
          c.fillStyle = '#546E7A'; c.beginPath(); c.arc(0, 0, 5.5, 0, TAU); c.fill();
          c.fillStyle = '#FF5252'; c.beginPath(); c.arc(0, 0, 2, 0, TAU); c.fill();
          c.strokeStyle = 'rgba(236,239,241,.85)'; c.lineWidth = 1.6;
          for (const [ox, oy] of [[-e.r, -e.r], [e.r, e.r], [e.r, -e.r], [-e.r, e.r]]) { const a = e.wob * 4 + ox; c.beginPath(); c.moveTo(ox - Math.cos(a) * 6, oy - Math.sin(a) * 6); c.lineTo(ox + Math.cos(a) * 6, oy + Math.sin(a) * 6); c.stroke(); }
          break;
        }
        case 'dump': {
          // 무단 폐기물 더미: 회갈색 사각 탱크 (고정 구조물)
          const r = e.r;
          c.fillStyle = 'rgba(70,50,35,.3)'; c.fillRect(-r + 4, -r * 0.7 + 6, r * 2, r * 1.6);
          c.fillStyle = '#7D6E63'; c.fillRect(-r, -r * 0.75, r * 2, r * 1.55);
          c.fillStyle = '#9E8E82'; c.fillRect(-r, -r * 0.75, r * 2, 7);
          c.strokeStyle = '#5D4F45'; c.lineWidth = 2;
          for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(-r + (i * r) / 2, -r * 0.75); c.lineTo(-r + (i * r) / 2, r * 0.8); c.stroke(); }
          c.fillStyle = '#3E3530'; c.beginPath(); c.ellipse(r * 0.4, -r * 0.75, 6, 3, 0, 0, TAU); c.fill();
          c.fillStyle = '#6B8E4E'; c.beginPath(); c.arc(-r * 0.5, r * 0.85, 4, 0, TAU); c.arc(r * 0.2, r * 0.9, 3, 0, TAU); c.fill();
          c.fillStyle = '#8E5CD9'; c.globalAlpha = 0.5 + 0.5 * Math.sin(this.t * 6); c.beginPath(); c.arc(-r * 0.4, -r * 0.2, 3, 0, TAU); c.fill(); c.globalAlpha = 1;
          break;
        }
        case 'ember': {
          // 산불 불씨 정령: 붉은 불꽃 다이아몬드
          const fl = Math.sin(e.wob * 2) * 2;
          c.fillStyle = 'rgba(255,90,31,.35)'; c.beginPath(); c.arc(0, 0, e.r + 6 + fl, 0, TAU); c.fill();
          c.fillStyle = '#E8432B';
          c.beginPath(); c.moveTo(0, -e.r - 5 - fl); c.lineTo(e.r, 0); c.lineTo(0, e.r + 3); c.lineTo(-e.r, 0); c.closePath(); c.fill();
          c.fillStyle = '#FFC857';
          c.beginPath(); c.moveTo(0, -e.r * 0.5 - fl); c.lineTo(e.r * 0.45, 1); c.lineTo(0, e.r * 0.6); c.lineTo(-e.r * 0.45, 1); c.closePath(); c.fill();
          break;
        }
        case 'logger': {
          // 대형 벌목기: 대형 기갑 실루엣 + 회전 톱날
          const r = e.r;
          c.fillStyle = 'rgba(60,40,20,.3)'; c.beginPath(); c.ellipse(4, r * 0.75, r * 1.1, r * 0.35, 0, 0, TAU); c.fill();
          c.fillStyle = '#3E3A36'; c.fillRect(-r, r * 0.35, r * 2, r * 0.45); c.fillRect(-r, -r * 0.8, r * 2, r * 0.42);
          c.fillStyle = '#F2A516'; c.fillRect(-r * 0.85, -r * 0.5, r * 1.7, r * 0.95);
          c.fillStyle = '#37474F'; c.fillRect(-r * 0.55, -r * 0.38, r * 0.7, r * 0.5);
          c.fillStyle = '#90CAF9'; c.fillRect(-r * 0.48, -r * 0.32, r * 0.56, r * 0.22);
          c.save(); c.translate(r * 0.95, 0); c.rotate(e.wob * 2.5);
          c.fillStyle = '#CFD8DC'; c.beginPath();
          for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, rr = i % 2 ? 13 : 20; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
          c.fill(); c.fillStyle = '#607D8B'; c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill(); c.restore();
          break;
        }
        case 'firecore': {
          // 대형 산불핵: 거대 화염구
          const fl = Math.sin(e.wob) * 4;
          const g = c.createRadialGradient(0, 0, 4, 0, 0, e.r + 16);
          g.addColorStop(0, '#FFF5C2'); g.addColorStop(0.35, '#FFB347'); g.addColorStop(0.7, '#FF5A1F'); g.addColorStop(1, 'rgba(200,40,0,0)');
          c.fillStyle = g; c.beginPath(); c.arc(0, 0, e.r + 16 + fl, 0, TAU); c.fill();
          c.fillStyle = '#E8432B';
          for (let i = 0; i < 6; i++) { const a = e.wob * 0.6 + (i / 6) * TAU; c.beginPath(); c.moveTo(Math.cos(a) * e.r * 0.8, Math.sin(a) * e.r * 0.8); c.lineTo(Math.cos(a + 0.25) * (e.r + 14 + fl), Math.sin(a + 0.25) * (e.r + 14 + fl)); c.lineTo(Math.cos(a + 0.5) * e.r * 0.8, Math.sin(a + 0.5) * e.r * 0.8); c.fill(); }
          c.fillStyle = '#5A1500'; c.beginPath(); c.arc(-12, -6, 5, 0, TAU); c.arc(12, -6, 5, 0, TAU); c.fill();
          break;
        }
      }
      if (e.flash > 0) {
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = 'rgba(255,255,255,.9)';
        c.beginPath(); c.arc(0, 0, e.r + 6, 0, TAU); c.fill();
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = 'rgba(255,255,255,.75)';
        c.beginPath(); c.arc(0, 0, e.r, 0, TAU); c.fill();
      }
      if (padded) {
        // P2 포자 둔화: 연초록 틴트 + 「둔화」 마크
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = 'rgba(156,255,87,.38)';
        c.beginPath(); c.arc(0, 0, e.r + 6, 0, TAU); c.fill();
        c.globalCompositeOperation = 'source-over';
        c.strokeStyle = 'rgba(80,227,164,.85)'; c.lineWidth = 1.5;
        c.beginPath(); c.arc(0, 0, e.r + 3, 0, TAU); c.stroke();
        c.font = 'bold 9px sans-serif'; c.textAlign = 'center';
        c.lineWidth = 2.5; c.strokeStyle = 'rgba(0,40,20,.8)'; c.strokeText('둔화', 0, -e.r - (e.stunT > 0 ? 16 : 5));
        c.fillStyle = '#B9F6A0'; c.fillText('둔화', 0, -e.r - (e.stunT > 0 ? 16 : 5));
      }
      if (e.stunT > 0) {
        c.fillStyle = '#FFEB3B'; c.font = '10px sans-serif'; c.textAlign = 'center';
        c.fillText('★ ★', Math.sin(this.t * 10) * 3, -e.r - 6);
      }
      c.restore();
      // 대형 벌목기 돌진 예고선
      if (e.tele) {
        const L = 520 * 0.75;
        c.save();
        c.globalAlpha = 0.35 + 0.5 * (1 - e.tele.t / 0.9);
        c.strokeStyle = '#FF3B30'; c.lineWidth = e.r * 1.4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + e.tele.ax * L, e.y + e.tele.ay * L); c.stroke();
        c.globalAlpha = 0.9; c.strokeStyle = '#FFCDD2'; c.lineWidth = 2; c.setLineDash([10, 8]);
        c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + e.tele.ax * L, e.y + e.tele.ay * L); c.stroke();
        c.restore();
      }
      // 체력바: 내 전투력 대비 상성 색상 (초록 압도 / 주황 적정 / 빨강 강적)
      if (isBossKind(e.kind)) {
        c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(e.x - 34, e.y - e.r - 14, 68, 6);
        c.fillStyle = POWER_COLOR[this.bossBand]; c.fillRect(e.x - 34, e.y - e.r - 14, 68 * (e.hp / e.maxHp), 6);
      } else if (e.kind === 'dump') {
        c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(e.x - 26, e.y - e.r - 12, 52, 5);
        c.fillStyle = barColor; c.fillRect(e.x - 26, e.y - e.r - 12, 52 * Math.max(0, e.hp / e.maxHp), 5);
        c.font = '800 10px sans-serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(40,25,15,.8)';
        c.strokeText('폐기물 · 우선 철거', e.x, e.y - e.r - 16); c.fillStyle = '#FFE0B2'; c.fillText('폐기물 · 우선 철거', e.x, e.y - e.r - 16);
      } else if (e.hp < e.maxHp || e.maxHp > 20) {
        c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(e.x - 10, e.y - e.r - 7, 20, 3);
        c.fillStyle = barColor; c.fillRect(e.x - 10, e.y - e.r - 7, 20 * Math.max(0, e.hp / e.maxHp), 3);
      }
    }
  }
  private drawEShots(c: CanvasRenderingContext2D) {
    for (const q of this.eshots) {
      if (q.dead) continue;
      c.fillStyle = q.color;
      c.beginPath(); c.arc(q.x, q.y, q.r + 2, 0, TAU); c.fill();
      c.fillStyle = '#FFF3E0';
      c.beginPath(); c.arc(q.x, q.y, q.r * 0.45, 0, TAU); c.fill();
    }
  }
  private drawProjectiles(c: CanvasRenderingContext2D) {
    for (const pr of this.projs) {
      if (pr.dead) continue;
      c.save(); c.translate(pr.x, pr.y);
      c.globalAlpha = this.dimA(pr.dim);
      const thin = pr.dim ? 0.7 : 1;
      if (pr.kind === 'leaf') {
        c.rotate(pr.t * 18);
        c.fillStyle = pr.color; c.beginPath(); c.ellipse(0, 0, 11 * thin, 4.5 * thin, 0, 0, TAU); c.fill();
      } else if (pr.kind === 'spore') {
        if (!pr.dim) { c.shadowColor = pr.color; c.shadowBlur = 12; }
        c.fillStyle = pr.color; c.beginPath(); c.arc(0, 0, pr.r * thin, 0, TAU); c.fill();
      } else if (pr.kind === 'seed') {
        c.rotate(Math.atan2(pr.vy, pr.vx));
        c.fillStyle = '#C8E6A0'; c.beginPath(); c.ellipse(0, 0, 6, 3, 0, 0, TAU); c.fill();
      } else if (pr.kind === 'bullet' || pr.kind === 'pellet') {
        c.rotate(Math.atan2(pr.vy, pr.vx));
        c.fillStyle = pr.color; c.beginPath(); c.ellipse(0, 0, pr.kind === 'bullet' ? 9 : 5, 3, 0, 0, TAU); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.ellipse(2, 0, 3, 1.5, 0, 0, TAU); c.fill();
      } else if (pr.kind === 'beam') {
        c.rotate(Math.atan2(pr.vy, pr.vx));
        c.shadowColor = pr.color; c.shadowBlur = 12;
        c.fillStyle = pr.color; c.beginPath(); c.ellipse(-8, 0, 22, 7, 0, 0, TAU); c.fill();
        c.fillStyle = '#E1F5FE'; c.beginPath(); c.ellipse(-4, 0, 14, 3, 0, 0, TAU); c.fill();
      } else {
        c.fillStyle = pr.color; c.beginPath(); c.arc(0, 0, pr.r * thin, 0, TAU); c.fill();
      }
      c.restore();
    }
  }
  private drawWeaponsAround(c: CanvasRenderingContext2D) {
    const p = this.player;
    for (const w of this.weapons) {
      const A = this.dimA(this.isDim(w));
      c.globalAlpha = A;
      if (w.def.kind === 'aura') {
        const R = this.wArea(w);
        c.fillStyle = w.transcended ? 'rgba(255,215,0,.12)' : 'rgba(180,224,90,.12)';
        c.beginPath(); c.arc(p.x, p.y, R, 0, TAU); c.fill();
        c.strokeStyle = w.transcended ? '#FFD54F' : w.def.color; c.lineWidth = this.isDim(w) ? 1.2 : 2.5;
        c.setLineDash([8, 10]); c.lineDashOffset = -this.t * 60;
        c.beginPath(); c.arc(p.x, p.y, R, 0, TAU); c.stroke();
        c.setLineDash([]);
      } else if (w.def.kind === 'orbit') {
        const n = this.wCount(w), R = this.wArea(w);
        for (let i = 0; i < n; i++) {
          const a = this.t * 4.2 + (i / n) * TAU;
          const ox = p.x + Math.cos(a) * R, oy = p.y + Math.sin(a) * R;
          if (!this.isDim(w)) { c.shadowColor = w.transcended ? '#FFD54F' : w.def.color; c.shadowBlur = 16; }
          c.fillStyle = '#fff'; c.beginPath(); c.arc(ox, oy, this.isDim(w) ? 5 : 7, 0, TAU); c.fill();
          c.fillStyle = w.def.color; c.beginPath(); c.arc(ox, oy, this.isDim(w) ? 3 : 4, 0, TAU); c.fill();
          c.shadowBlur = 0;
        }
      }
    }
    c.globalAlpha = 1;
  }
  private drawSquad(c: CanvasRenderingContext2D) {
    const p = this.player;
    if (p.inv > 0 && Math.floor(p.inv * 20) % 2 === 0) return;
    const magnet = SURVIVOR.magnetBase * p.magnetMult;
    if (this.forest.p1) {
      // P1: 자석 링 점등
      c.strokeStyle = `rgba(156,255,87,${0.42 + 0.15 * Math.sin(this.t * 4)})`; c.lineWidth = 2;
      c.setLineDash([10, 6]); c.lineDashOffset = -this.t * 20;
      c.beginPath(); c.arc(p.x, p.y, magnet, 0, TAU); c.stroke();
      c.setLineDash([]); c.lineDashOffset = 0;
    } else {
      c.strokeStyle = 'rgba(105,240,130,.18)'; c.lineWidth = 1;
      c.beginPath(); c.arc(p.x, p.y, magnet, 0, TAU); c.stroke();
    }
    const bob = p.moving ? Math.sin(this.t * 14) * 1.5 : 0;
    const ang = Math.atan2(p.dirY, p.dirX);
    // 탈것
    c.save();
    c.translate(p.x, p.y + 4);
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 12, 24, 8, 0, 0, TAU); c.fill();
    c.rotate(ang);
    const v = this.vehicle;
    c.fillStyle = v.color; c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 2;
    const len = v.mode === 'boat' ? 30 : v.seats >= 4 ? 28 : v.seats >= 2 ? 24 : 20;
    const wid = v.seats >= 4 ? 20 : v.seats >= 2 ? 16 : 10;
    c.beginPath(); c.ellipse(0, 0, len, wid, 0, 0, TAU); c.fill(); c.stroke();
    if (v.mode === 'fly') {
      c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 3;
      const ra = this.t * 30;
      c.beginPath(); c.moveTo(Math.cos(ra) * 34, Math.sin(ra) * 34); c.lineTo(-Math.cos(ra) * 34, -Math.sin(ra) * 34); c.stroke();
    }
    c.restore();
    // 스쿼드 컴팩트 원형/오각 대형 (리더 중앙)
    const members = this.weapons.filter((w) => w.slot >= 0).sort((a, b) => a.slot - b.slot);
    const others = members.slice(1);
    others.forEach((w, i) => {
      const a = ang + Math.PI + ((i - (others.length - 1) / 2) * TAU) / Math.max(5, others.length + 1);
      const ox = p.x + Math.cos(a) * 22, oy = p.y + Math.sin(a) * 22 + bob;
      this.drawPortrait(c, w.pid, ox, oy, 9, w.joined);
    });
    if (members[0]) this.drawPortrait(c, members[0].pid, p.x, p.y - 2 + bob, 15, members[0].joined, true);
    else { c.font = '20px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(v.icon, p.x, p.y - 2 + bob); c.textBaseline = 'alphabetic'; }
    // v4.5 월드 스페이스 내구도 바 (상단 HUD에서 이동) + 과열 표시
    const hpR = Math.max(0, p.hp / p.maxHp);
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(p.x - 23, p.y + 22, 46, 6);
    c.fillStyle = hpR > 0.35 ? '#69F082' : '#FF5252';
    c.fillRect(p.x - 22, p.y + 23, 44 * hpR, 4);
    if (this.peace) { c.fillStyle = 'rgba(255,253,231,.9)'; c.fillRect(p.x - 22, p.y + 23, 44 * hpR, 1); }
    if (p.overheat > 0) {
      c.font = '800 10px sans-serif'; c.textAlign = 'center'; c.fillStyle = '#FF7043';
      c.fillText(`🔥 과열 ${p.overheat.toFixed(1)}`, p.x, p.y + 40);
    }
  }
  private drawPortrait(c: CanvasRenderingContext2D, pid: string, x: number, y: number, r: number, joined: boolean, leader = false) {
    const pros = PROSPECTOR_MAP[pid];
    const rec = this.img(pid);
    c.save();
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.closePath();
    c.fillStyle = pros?.color ?? '#1A6B3C'; c.fill();
    c.clip();
    if (rec?.ok) c.drawImage(rec.img, x - r, y - r - 1, r * 2, r * 2.4);
    else {
      c.fillStyle = '#fff'; c.font = `bold ${Math.round(r * 0.8)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(pros ? pros.name_en.split(' ').map((s) => s[0]).join('').slice(0, 2) : '?', x, y);
      c.textBaseline = 'alphabetic';
    }
    c.restore();
    c.strokeStyle = leader ? '#FFD54F' : joined ? '#9BFFE0' : '#FFFFFF';
    c.lineWidth = leader ? 3 : 2;
    if (joined) c.setLineDash([3, 2]);
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
    c.setLineDash([]);
  }
  private drawWaves(c: CanvasRenderingContext2D) {
    for (const wv of this.waves) {
      const a = Math.max(0, 1 - wv.r / wv.maxR);
      c.strokeStyle = wv.color; c.globalAlpha = (0.25 + 0.6 * a) * this.dimA(wv.dim); c.lineWidth = wv.width * (0.4 + a) * (wv.dim ? 0.5 : 1);
      c.beginPath(); c.arc(wv.x, wv.y, wv.r, 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
  }
  private drawFx(c: CanvasRenderingContext2D) {
    for (const f of this.fx) {
      const k = f.life / f.max;
      const A = this.dimA(f.dim);
      const thin = f.dim ? 0.5 : 1;
      switch (f.kind) {
        case 'particle':
          c.globalAlpha = k * A; c.fillStyle = f.color;
          c.beginPath(); c.arc(f.x, f.y, f.size * (0.5 + k * 0.5), 0, TAU); c.fill();
          break;
        case 'bolt':
          c.globalAlpha = k * A; c.strokeStyle = '#fff'; c.lineWidth = 3.5 * thin;
          if (!f.dim) { c.shadowColor = f.color; c.shadowBlur = 14; }
          c.beginPath(); f.pts.forEach((pt, i) => (i ? c.lineTo(pt.x, pt.y) : c.moveTo(pt.x, pt.y))); c.stroke();
          c.strokeStyle = f.color; c.lineWidth = 1.5 * thin; c.stroke(); c.shadowBlur = 0;
          break;
        case 'arc':
          c.globalAlpha = k * A; c.strokeStyle = f.color; c.lineWidth = (10 * k + 2) * thin;
          c.beginPath(); c.arc(f.x, f.y, f.r * (0.8 + 0.2 * (1 - k)), f.a - f.spread / 2, f.a + f.spread / 2); c.stroke();
          break;
        case 'ring':
          c.globalAlpha = k * A; c.strokeStyle = f.color; c.lineWidth = 4 * thin;
          c.beginPath(); c.arc(f.x, f.y, f.r * (1.1 - 0.3 * k), 0, TAU); c.stroke();
          c.globalAlpha = k * 0.25 * A; c.fillStyle = f.color; c.fill();
          break;
        case 'column': {
          c.globalAlpha = k * A;
          const g = c.createLinearGradient(f.x, f.y - 200, f.x, f.y);
          g.addColorStop(0, 'rgba(94,184,255,0)'); g.addColorStop(1, 'rgba(160,215,255,.9)');
          c.fillStyle = g; c.fillRect(f.x - f.r * 0.5 * thin, f.y - 200, f.r * thin, 200);
          c.fillStyle = 'rgba(94,184,255,.35)'; c.beginPath(); c.ellipse(f.x, f.y, f.r, f.r * 0.45, 0, 0, TAU); c.fill();
          break;
        }
        case 'spike': {
          const hgt = 34 * Math.sin((1 - k) * Math.PI);
          c.globalAlpha = A; c.fillStyle = f.color;
          c.beginPath(); c.moveTo(f.x - f.r * 0.6 * thin, f.y); c.lineTo(f.x, f.y - hgt - 6); c.lineTo(f.x + f.r * 0.6 * thin, f.y); c.closePath(); c.fill();
          break;
        }
        case 'vine': {
          c.globalAlpha = k; c.strokeStyle = '#7CB342'; c.lineWidth = 4;
          c.beginPath(); c.moveTo(f.x1, f.y1);
          c.quadraticCurveTo((f.x1 + f.x2) / 2 + 16, (f.y1 + f.y2) / 2 - 16, f.x2, f.y2); c.stroke();
          c.fillStyle = '#AED581'; c.beginPath(); c.arc(f.x2, f.y2, 6, 0, TAU); c.fill();
          break;
        }
        case 'rainfx': {
          // 사선 빗줄기 + 지면 원형 파문
          c.globalAlpha = Math.min(1, k * 1.5) * A;
          c.strokeStyle = 'rgba(170,220,255,.85)'; c.lineWidth = 1.5 * thin;
          const n = this.fxMinimal ? 6 : 14;
          for (let i = 0; i < n; i++) {
            const ox = ((i * 37.3) % (f.r * 2)) - f.r, oy = ((i * 53.1) % (f.r * 1.6)) - f.r * 0.8;
            const fall = ((1 - k) * 160 + i * 23) % 60;
            const x0 = f.x + ox + 14 - fall * 0.35, y0 = f.y + oy - 60 + fall;
            c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 - 7, y0 + 18); c.stroke();
          }
          c.strokeStyle = 'rgba(200,235,255,.8)'; c.lineWidth = 1.5;
          for (let j = 0; j < 3; j++) {
            const rr = f.r * (0.25 + 0.35 * j + (1 - k) * 0.5);
            c.globalAlpha = k * A * (1 - j * 0.25);
            c.beginPath(); c.ellipse(f.x + (j - 1) * f.r * 0.25, f.y + (j % 2) * 6, rr, rr * 0.45, 0, 0, TAU); c.stroke();
          }
          break;
        }
        case 'bloom': {
          // 수호목 충격파 꽃 확산
          const grow = Math.min(1, (1 - k) * 4);
          c.globalAlpha = Math.min(1, k * 2);
          c.fillStyle = f.color;
          for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; c.beginPath(); c.arc(f.x + Math.cos(a) * f.size * grow, f.y + Math.sin(a) * f.size * grow, f.size * 0.7 * grow, 0, TAU); c.fill(); }
          c.fillStyle = '#FFB300'; c.beginPath(); c.arc(f.x, f.y, f.size * 0.6 * grow, 0, TAU); c.fill();
          break;
        }
        case 'text':
          c.globalAlpha = Math.min(1, k * 1.6) * A;
          c.font = `900 ${f.size}px sans-serif`; c.textAlign = 'center';
          c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.7)'; c.strokeText(f.text, f.x, f.y);
          c.fillStyle = f.color; c.fillText(f.text, f.x, f.y);
          break;
      }
    }
    c.globalAlpha = 1;
  }
  private drawMinimap(c: CanvasRenderingContext2D) {
    const size = 92, cell = size / MAP.cols;
    const x0 = 10, y0 = this.h - size - 14;
    c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x0 - 3, y0 - 3, size + 6, size + 6);
    for (let r = 0; r < MAP.rows; r++) for (let col = 0; col < MAP.cols; col++) {
      const idx = sectorIdx(col, r);
      const cl = this.cleared.has(idx), vis = this.visited.has(idx);
      c.fillStyle = cl ? '#2E7D32' : vis ? '#8D6E63' : this.rowOpen(r) ? '#263238' : '#12171A';
      c.fillRect(x0 + col * cell + 0.5, y0 + r * cell + 0.5, cell - 1, cell - 1);
      if (isBossSector(idx)) { c.fillStyle = cl ? '#FFD54F' : '#FF5252'; c.fillRect(x0 + col * cell + cell / 2 - 1.5, y0 + r * cell + cell / 2 - 1.5, 3, 3); }
    }
    const p = this.player;
    c.fillStyle = '#FFEB3B';
    c.beginPath(); c.arc(x0 + (p.x / this.worldPx) * size, y0 + (p.y / this.worldPx) * size, 2.5, 0, TAU); c.fill();
    c.strokeStyle = '#FFEB3B'; c.lineWidth = 1;
    c.strokeRect(x0 + sectorCol(this.curSector) * cell, y0 + sectorRow(this.curSector) * cell, cell, cell);
  }
}
