// v4.1 탐험·관문 지형 맵 — 체급 1~3 · 10×10(100구획) 설정
// 튜닝: 지형 출현 확률 / 난이도 곡선 / 구획 정화 조건 / 오버타임 배율

export type ClassId = 1 | 2 | 3;
export const CLASS_IDS: ClassId[] = [1, 2, 3];

export interface TerrainWeights {
  /** 좁은 길목(협곡) 구획 확률 */
  canyon: number;
  /** 막다른 곳(Dead-End) 구획 확률 — 끝에 조각 상자/황금 양분 상자 */
  deadEnd: number;
  /** 돌무더기·덩굴 벽 덩어리 수 [min, max] */
  rocks: [number, number];
  /** 작은 웅덩이 수 [min, max] */
  ponds: [number, number];
  /** 강·습지 띠 확률 (얕은 여울 포함) */
  river: number;
  /** 강 폭(타일) [min, max] */
  riverWidth: [number, number];
  /** 우회 언덕(절벽) 확률 */
  cliff: number;
  /** 절벽 띠 두께(타일) */
  cliffThick: number;
  /** 불법 벌목 기지 확률 */
  camp: number;
  /** 산불 지대 확률 */
  fire: number;
  /** 위인 합류 스팟 확률 */
  joinSpot: number;
  /** v4.2 무단 폐기물 더미(구조물형 위협) 확률 */
  dump: number;
}

export interface ClassSpec {
  id: ClassId;
  name: string;
  area: string;
  desc: string;
  seed: number;
  terrain: TerrainWeights;
  /** 지형 기본 톤 */
  groundRgb: [number, number, number];
}

export const CLASSES: Record<ClassId, ClassSpec> = {
  1: {
    id: 1, name: '체급 1 · 마이크로', area: '100㎡', seed: 1101,
    desc: '좁은 덩굴 통로 · 돌무더기 · 작은 웅덩이',
    terrain: { canyon: 0.35, deadEnd: 0.2, rocks: [3, 6], ponds: [1, 3], river: 0.0, riverWidth: [3, 3], cliff: 0.0, cliffThick: 2, camp: 0, fire: 0, joinSpot: 0.16, dump: 0.14 },
    groundRgb: [58, 92, 50],
  },
  2: {
    id: 2, name: '체급 2 · 클러스터', area: '1ha', seed: 2207,
    desc: '강·습지(둔화) · 우회 언덕(절벽) · 막다른 길(조각 상자)',
    terrain: { canyon: 0.2, deadEnd: 0.2, rocks: [2, 4], ponds: [1, 2], river: 0.5, riverWidth: [3, 5], cliff: 0.45, cliffThick: 2, camp: 0, fire: 0, joinSpot: 0.14, dump: 0.2 },
    groundRgb: [52, 84, 52],
  },
  3: {
    id: 3, name: '체급 3 · 매크로', area: '10ha 분할', seed: 3313,
    desc: '아마존 지류 · 대형 절벽 · 불법 벌목 기지 · 산불 지대',
    terrain: { canyon: 0.15, deadEnd: 0.2, rocks: [2, 4], ponds: [0, 2], river: 0.6, riverWidth: [5, 7], cliff: 0.5, cliffThick: 3, camp: 0.3, fire: 0.3, joinSpot: 0.12, dump: 0.24 },
    groundRgb: [70, 78, 46],
  },
};

export const MAP = {
  cols: 10,
  rows: 10,
  /** 구획 1개 = 24×24 타일 */
  sectorTiles: 24,
  tile: 40,
  /** 관문(구획 경계 통로) 폭 — 스쿼드 폭(≈60px)의 2.5배 이상 = 4타일(160px) */
  gateWidth: 4,
  /** 10단위 관문 보스 구획 (10, 20, …, 100) */
  bossEvery: 10,
};

/** 구획 번호(1~100) ↔ 좌표. 1행: 1~10, 2행: 11~20 … */
export const sectorCol = (idx: number) => (idx - 1) % MAP.cols;
export const sectorRow = (idx: number) => Math.floor((idx - 1) / MAP.cols);
export const sectorIdx = (col: number, row: number) => row * MAP.cols + col + 1;
export const isBossSector = (idx: number) => idx % MAP.bossEvery === 0;

/** 난이도 곡선: 체급 1 구획 1 = ×1.0 → 체급 3 구획 100 = ×20 (지수) */
export function sectorScale(cls: ClassId, idx: number) {
  const g = (cls - 1) * 100 + (idx - 1);
  return Math.pow(20, g / 299);
}
/** v4.5 체급별 적·관문 내구도 배율 (면적·CFR 성장 폭 반영 계단식) — 체급 1 ×1.0 · 체급 2 ×6.5 · 체급 3 ×25 */
export const CLASS_DURABILITY: Record<ClassId, number> = { 1: 1.0, 2: 6.5, 3: 25.0 };
/** 적·관문 내구도 배율 = 체급 내구도(계단) × 체급 안 구획 곡선(구획 1 ×1.0 → 구획 100 ×2.7)
 *  체급 1은 기존 sectorScale 과 동일 · 체급 2 구획 1 = ×6.5 · 체급 3 구획 1 = ×25 */
export function durabilityScale(cls: ClassId, idx: number) {
  return CLASS_DURABILITY[cls] * sectorScale(1, idx);
}
/** 구획 보상 배율 (Gold·Cg) */
export function sectorRewardMult(cls: ClassId, idx: number) {
  const g = (cls - 1) * 100 + (idx - 1);
  return 1 + g / 60;
}

export const SECTOR_RULES = {
  /** 구획 정화 조건: 구획 안 처치 수 */
  purgeKills: 34,
  purgeKillsPerClass: 8,
  /** 관문 바리케이드 내구도 (× 구획 난이도) — v4.2: 90 → 250 (≈2.8배) */
  barricadeHp: 250,
  /** 관문 장벽 복구: 마지막 타격 후 N초 경과 시 초당 최대 내구도의 X 비율 회복 */
  gateRegenDelay: 3,
  gateRegenPct: 0.02,
  /** 관문 경보 증원: 내구도 비율 임계값 · 증원 규모 */
  gateAlarms: [0.7, 0.35] as number[],
  alarmPests: 14,
  alarmElites: 4,
  /** 관문 보스 기본 내구도 (× 구획 난이도) */
  gateBossHp: 800,
  /** 관문 보스 격파 시 위인 조각 드롭 수 [min, max] */
  gateBossFragments: [6, 10] as [number, number],
  /** 구획 정화 보너스 드롭 */
  purgeSeeds: 2,
  purgeGold: 6,
  /** 자동 소탕 보상 = 정화 보너스 × 이 비율 */
  sweepRewardRate: 0.5,
};

export const OVERTIME = {
  base: 60,
  segment: 30,
  /** 오버타임 n회차 보상 배율 = 1 + 0.5n  (1.5× → 2.0× → 2.5×) */
  rewardStep: 0.5,
  /** 오버타임 n회차 적 스펙 */
  hpStep: 0.6,
  dmgStep: 0.3,
  spawnStep: 0.35,
  /** 오버타임 중 사망 시 오버타임 추가분 수령률 */
  deathKeepOvertime: 0.5,
  /** 기본 60초 안에 사망 시 수령률 */
  deathKeepBase: 0.5,
};

/** 체력바 상성 색상 기준 (내 전투력 / 적 위협도) */
export const POWER_BANDS = { green: 1.5, orange: 0.75 };
export type PowerBand = 'green' | 'orange' | 'red';
export const POWER_LABEL: Record<PowerBand, string> = { green: '압도', orange: '적정', red: '강적 · 우회 권장' };
export const POWER_SHORT: Record<PowerBand, string> = { green: '초록', orange: '주황', red: '강적' };
export const POWER_COLOR: Record<PowerBand, string> = { green: '#4CD964', orange: '#FF9F0A', red: '#FF453A' };
export function bandOf(ratio: number): PowerBand {
  return ratio >= POWER_BANDS.green ? 'green' : ratio >= POWER_BANDS.orange ? 'orange' : 'red';
}

/** v4.4 체급 승급 고목 식재 제약 (튜닝용) — 다음 체급 해금 = 최종 관문 보스 격파 AND 해당 체급 맵 고목 식재 수 */
export const SCALE_PROMOTION_TREES: Record<ClassId, number> = { 1: 1, 2: 5, 3: 12 };
/** v4.4 고목 성소 규격 · 동작 */
export const SANCTUARY = {
  /** 구획당 고목 식재 상한 */
  maxTreesPerSector: 5,
  /** 성소 지름 = 구획 너비 × 9% (탈것 지름의 약 2.8배) */
  diameterPct: 0.09,
  /** 성소 내부 초당 회복 = 최대 HP × 15% */
  healPctPerSec: 0.15,
  /** v4.5 불(반딧불 오브) 수 = 진입 가능 횟수 */
  fires: 5,
  /** v4.5 경계 떨림 방지: 완전히 나온 뒤 이 시간(초) 이상 지나야 재진입 시 불 소모 */
  reentryGrace: 2.0,
  /** v4.5 불 5개 소등 후 이탈 → 비활성 · 전투 시간 기준 재충전(초) */
  cooldown: 30,
};
/** v4.4 공용 고목 성소 (타 개척자 NPC 테스트 배치) — 체급별 구획 */
export const SHARED_SANCTUARIES: Record<ClassId, { idx: number; owner: string; trees: number }[]> = {
  1: [{ idx: 3, owner: '이웃 개척자 루아', trees: 2 }, { idx: 8, owner: '이웃 개척자 도담', trees: 1 }],
  2: [{ idx: 4, owner: '이웃 개척자 하람', trees: 3 }, { idx: 9, owner: '이웃 개척자 루아', trees: 2 }, { idx: 16, owner: '이웃 개척자 새벽', trees: 1 }],
  3: [{ idx: 2, owner: '이웃 개척자 도담', trees: 4 }, { idx: 7, owner: '이웃 개척자 하람', trees: 2 }],
};

export const HOOK = { cooldown: 4, chestRange: 460, enemyRange: 380, stun: 1 };
