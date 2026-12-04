// FORefore Prospector MVP — 밸런스 상수 (튜닝은 이 파일 + prospectors_mvp.json 에서)

export type PhaseId = 'P1' | 'P2' | 'P3' | 'P4';
export const PHASE_ORDER: PhaseId[] = ['P1', 'P2', 'P3', 'P4'];
export const MAX_TIER = 10;

export interface PhaseSpec {
  id: PhaseId;
  label: string;
  tiers: number[];
  tierRange: string;
  /** S-08 잎 수 */
  leaves: number;
  /** Tending 연속 실행 한도 */
  charges: number;
  /** 회복 시간(분) */
  recoveryMin: number;
  /** Recovery Skip 단가 (Cg/min) */
  skipRatePerMin: number;
  /** 개체당 CFR (g/hr) */
  cfrPerPlant: number;
  /** S-08 잎이 0→100% 차오르는 시간(ms) */
  fillMs: number;
  /** S-08 드롭 수 배수 */
  dropMult: number;
  color: string;
}

export const PHASES: Record<PhaseId, PhaseSpec> = {
  P1: { id: 'P1', label: '지피·저층', tiers: [1, 2, 3], tierRange: 'T1~T3', leaves: 4, charges: 5, recoveryMin: 30, skipRatePerMin: 1.0, cfrPerPlant: 2, fillMs: 1700, dropMult: 1, color: 'var(--color-p1)' },
  P2: { id: 'P2', label: '양치식물', tiers: [4, 5, 6], tierRange: 'T4~T6', leaves: 6, charges: 4, recoveryMin: 60, skipRatePerMin: 1.5, cfrPerPlant: 8, fillMs: 1500, dropMult: 1.5, color: 'var(--color-p2)' },
  P3: { id: 'P3', label: '종자식물', tiers: [7, 8, 9], tierRange: 'T7~T9', leaves: 8, charges: 3, recoveryMin: 90, skipRatePerMin: 2.5, cfrPerPlant: 30, fillMs: 1300, dropMult: 2, color: 'var(--color-p3)' },
  P4: { id: 'P4', label: '고목', tiers: [10], tierRange: 'T10', leaves: 12, charges: 2, recoveryMin: 180, skipRatePerMin: 5.0, cfrPerPlant: 180, fillMs: 1100, dropMult: 3, color: 'var(--color-p4)' },
};

/** v4.4 Phase 짧은 분류명 (선태 · 양치 · 종자 · 고목) */
export const PHASE_SHORT: Record<PhaseId, string> = { P1: '선태', P2: '양치', P3: '종자', P4: '고목' };

// ── v4.4 Tier별 1차 CFR 기준표 (1개체 기본 g/hr) ──
export const TIER_CFR: Record<number, number> = {
  1: 0.2, 2: 0.4, 3: 0.8,
  4: 1.6, 5: 3.2, 6: 6.0,
  7: 12.0, 8: 24.0, 9: 48.0,
  10: 110.0,
};
/** T10 돌연변이(✦ PREMIUM) 고목 CFR */
export const TIER_CFR_T10_PREMIUM = 143.0;
/** 지속 성장(성숙도): 식재 직후 50% → 시간·런 완료로 최대 100% (상한 고정) */
export const MATURITY = {
  start: 0.5,
  max: 1.0,
  /** 50% → 100% 까지 걸리는 게임 시간(시간) */
  fullHours: 24,
  /** 런 완료 시 출격 구획 Cell 성숙도 + */
  runBonusHome: 0.05,
  /** 런 완료 시 그 외 Cell 성숙도 + */
  runBonusOther: 0.02,
};
/** v4.4 전장 공격력 치환 (탄소 정화력) */
export const CFR_POWER = {
  /** globalMult = 1 + globalK × √(계정 전체 CFR) */
  globalK: 0.15,
  /** 구획 홈그라운드 기준 CFR (체급별) — localMult = 1 + min(1, 구획CFR / ref) */
  sectorRef: { 1: 80, 2: 200, 3: 500 } as Record<number, number>,
  /** 홈그라운드 배수 상한 (×2.0 고정) */
  localCap: 2.0,
};

// ── v4.4 같은 Phase 이종 Tier 합성 (종 무관) ──
export const HETERO_MERGE: Record<1 | 2, { up: number; keep: number; down: number }> = {
  /** 1단 차이: 높은 쪽+1 진화 45% / 높은 쪽 유지 55% (낮은 쪽 소모) */
  1: { up: 45, keep: 55, down: 0 },
  /** 2단 차이: 진화 20% / 유지 70% / 높은 쪽 1단 강등 10% */
  2: { up: 20, keep: 70, down: 10 },
};

export function tierPhase(t: number): PhaseId {
  if (t <= 3) return 'P1';
  if (t <= 6) return 'P2';
  if (t <= 9) return 'P3';
  return 'P4';
}

// ── S-06 머지 정본 확률 (success / great / fail, %) ──
export interface MergeRow { success: number; great: number; fail: number; boundary: boolean }
const SAME: MergeRow = { success: 95, great: 5, fail: 0, boundary: false };
export const MERGE_TABLE: Record<number, MergeRow> = {
  1: SAME, 2: SAME,
  3: { success: 75, great: 5, fail: 20, boundary: true },
  4: SAME, 5: SAME,
  6: { success: 62, great: 3, fail: 35, boundary: true },
  7: SAME, 8: SAME,
  9: { success: 50, great: 1, fail: 49, boundary: true },
};
export const MERGE_RULES = {
  catalystFailCut: 0.5, // Catalyst: 실패율 50% 감축
  premiumInputFailCutPp: 5, // ✦ PREMIUM 재료 1개당 경계 실패율 -5%p
  sameTierJump: 2, // 동일 Phase 대성공 시 +2 Tier
};

// ── S-08 광합성 ──
export const S08 = {
  zoneCenter: 85, // 목표 존 80~90%
  perfectHalfBase: 5,
  goodExtra: 7, // Perfect 존 바깥 ±7% 까지 GOOD
  comboStep: 0.1,
  comboCapBase: 1.75,
  comboCapRainforest: 2.0,
  cutinEvery: 3,
  dropWeights: { 1: 70, 2: 22, 3: 8 } as Record<1 | 2 | 3, number>,
  goldMin: 10,
  goldMax: 100,
  buffDurationMin: 30,
  buffMinPct: 5,
  buffMaxPct: 30,
};
/** S-08 보상은 어떤 Phase 를 플레이해도 오직 이 Tier 들만 드롭 (FROZEN) */
export const P1_REWARD_TIERS = [1, 2, 3] as const;

// ── S-07 부숙조 / Nursery ──
export const COMPOST = {
  /** 투입 가능한 최대 Tier (P1~P2 = T1~T6). P3·T10 투입 원천 차단 */
  maxTier: 6,
  fuelMinPerTier: { 1: 5, 2: 8, 3: 12, 4: 20, 5: 30, 6: 45 } as Record<number, number>,
  multBasic: 3.0,
  multAdvanced: 5.0,
  advancedBurnRate: 2, // 고급 모드는 가동 시간 2배 속도로 소모
  advancedSwitchGold: 200,
  maxFuelMin: 720,
};
export const NURSERY = {
  baseItemsPerMin: 0.1, // ×1.0 기준 10분당 1개
  cap: 30,
  baseT2Chance: 0.25,
};
export const TESLA = { durationMin: 10, cooldownMin: 60, mult: 1.2 };

// ── 상점 ──
export const SHOP = { catalystCg: 300, catalystGold: 800 };
export const MAX_DISCOUNT = 0.7;

// ── Cell ──
export const CELL = {
  synergyPerPhasePct: 6,
  synergyPerSpeciesPct: 3,
  synergyCapPct: 20,
  premiumP4Mult: 1.5,
  /** v4.4 신규 계정 시작 숲 — 체급 1 · 구획 1 Cell 에 식재된 Tier별 개체 수 */
  initialCell: { 1: 8, 2: 4, 3: 2, 4: 2 } as Record<number, number>,
};

export const AMAZON_SPECIES = [
  { id: 'mahogany', ko: '마호가니', sci: 'Swietenia macrophylla' },
  { id: 'acai', ko: '아사이', sci: 'Euterpe oleracea' },
  { id: 'brazil_nut', ko: '브라질너트', sci: 'Bertholletia excelsa' },
  { id: 'kapok', ko: '카포크', sci: 'Ceiba pentandra' },
  { id: 'cedrela', ko: '시드라', sci: 'Cedrela odorata' },
];

// ── 태그 시너지 4종 ──
export type SynergyId = 'resonance' | 'ferment' | 'rainforest' | 'scale';
export const SYNERGIES: { id: SynergyId; name: string; tags: string[]; desc: string }[] = [
  { id: 'resonance', name: '유전 촉매 공명', tags: ['#합성'], desc: '#합성 2인: Phase 경계 머지 실패 시 강등 50% 방어' },
  { id: 'ferment', name: '녹색 발효 가속', tags: ['#부숙'], desc: '#부숙 2인: 부숙 가동 중 10% 확률 재료 더블' },
  { id: 'rainforest', name: '열대우림 순환', tags: ['#생태'], desc: '#생태 2인: S-08 숲 지원 효과(이속·장판·터렛·수호목) +25%' },
  { id: 'scale', name: '규모의 경제', tags: ['#경제', '#생산'], desc: '#경제/#생산 2인: Cg/Gold 소모 -10% · Nursery 속도 +15%' },
];
export const SYNERGY_VALUES = {
  resonanceDefense: 0.5,
  fermentDouble: 0.1,
  scaleDiscount: 0.1,
  scaleNurserySpeed: 0.15,
};

export const INITIAL = {
  gold: 500,
  cg: 1500,
  catalyst: 2,
  inv: [0, 14, 6, 2, 0, 0, 0, 0, 0, 0, 0],
};

export const SPEED_OPTIONS = [1, 10, 60, 300];
export const APP_VERSION = 'v4.5-MVP';

// ── S-08 「아마존 숲 수호 런」 (60초 뱀서라이크) ──
export const SURVIVOR = {
  duration: 60,
  bossAt: 50,
  arena: 1150,
  playerHp: 100,
  playerSpeed: 150,
  magnetBase: 72,
  defeatKeep: 0.5, // 조기 사망 시 주운 재료 50% 유지
  maxEnemies: 260,
  /** 양분 충전 바 필요량: base + step × 각성 횟수 */
  bioNeedBase: 8,
  bioNeedStep: 7,
  phase: {
    P1: { hpMult: 1.0, spawnMult: 1.0, dmgMult: 1.0, rewardMult: 1.0, clearSeeds: 4, clearGold: 40, bossHp: 320, bossCg: 30, bossName: '대형 벌목기' },
    P2: { hpMult: 1.7, spawnMult: 1.15, dmgMult: 1.3, rewardMult: 1.5, clearSeeds: 6, clearGold: 70, bossHp: 320, bossCg: 60, bossName: '산불 정령' },
    P3: { hpMult: 2.6, spawnMult: 1.3, dmgMult: 1.6, rewardMult: 2.2, clearSeeds: 9, clearGold: 120, bossHp: 320, bossCg: 110, bossName: '대형 벌목기' },
    P4: { hpMult: 3.8, spawnMult: 1.45, dmgMult: 2.0, rewardMult: 3.2, clearSeeds: 14, clearGold: 200, bossHp: 320, bossCg: 200, bossName: '산불 정령' },
  } as Record<PhaseId, { hpMult: number; spawnMult: number; dmgMult: number; rewardMult: number; clearSeeds: number; clearGold: number; bossHp: number; bossCg: number; bossName: string }>,
  /** v4.3 내 숲 → 전장 혜택 (Cell 식재 상태) */
  forest: {
    /** P1 이끼 카펫: 1그루 이상 식재 시 고정 이속 +15% · 자석 +25% */
    p1SpeedPct: 15, p1MagnetPct: 25,
    /** P2 포자 둔화 지대: 적 이속 -40% · 받는 피해 +20% · 4초 펄스 */
    padMax: 4, padRadius: 74, padSlow: 0.4, padVuln: 0.2, padPulse: 4,
    /** P3 씨앗 터렛: 뿌리내린 자리 고정 · 멀어지면 재착근 */
    turretMax: 4, turretDmg: 9, turretCd: 1.1, turretRange: 360, turretReroot: 520,
    /** P4 수호목: 12초 충전 충격파 (넉백 · 회복 · 녹화) */
    shockInterval: 12, shockDmg: 30, shockHeal: 12, treeReroot: 640,
    /** 비·물 공격 복원 지면 위 초당 회복 */
    wetHeal: 3,
    rainforestBoost: 1.25,
  },
};
