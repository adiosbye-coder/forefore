// v4.1 탈것 — 차고(Garage)에서 Gold로 구매 · 기본 공격 업그레이드

export type VehicleAttack = 'bullet' | 'splash' | 'shotgun' | 'cannon' | 'mortar' | 'laser';
/** 지형 이동 모드 */
export type MoveMode = 'land' | 'boat' | 'atv' | 'amphi' | 'fly';

export interface VehicleDef {
  id: string;
  name: string;
  icon: string;
  seats: number;
  price: number;
  mode: MoveMode;
  /** 평지 이동속도 배율 */
  landSpeed: number;
  desc: string;
  attack: VehicleAttack;
  attackName: string;
  baseDmg: number;
  baseCd: number;
  baseArea: number;
  baseCount: number;
  maxCount: number;
  color: string;
  /** 접촉 넉백(ATV) 피해 */
  ram?: number;
}

export const VEHICLES: VehicleDef[] = [
  { id: 'kickboard', name: '전동 킥보드', icon: '🛴', seats: 1, price: 0, mode: 'land', landSpeed: 1.15,
    desc: '평지 고속 · 강에서 둔화(-45%)', attack: 'bullet', attackName: '전방 단발 탄환',
    baseDmg: 12, baseCd: 0.45, baseArea: 1, baseCount: 1, maxCount: 4, color: '#FFE082' },
  { id: 'canoe', name: '접이식 카누', icon: '🛶', seats: 2, price: 1500, mode: 'boat', landSpeed: 0.9,
    desc: '강·습지 둔화 무시(+15%)', attack: 'splash', attackName: '부채꼴 물보라',
    baseDmg: 10, baseCd: 0.9, baseArea: 120, baseCount: 3, maxCount: 7, color: '#81D4FA' },
  { id: 'atv', name: '4륜 ATV', icon: '🏍', seats: 2, price: 3000, mode: 'atv', landSpeed: 1.05,
    desc: '좁은 길·언덕 돌파 · 접촉 넉백', attack: 'shotgun', attackName: '근거리 산탄',
    baseDmg: 9, baseCd: 0.85, baseArea: 1, baseCount: 5, maxCount: 9, color: '#FFB74D', ram: 14 },
  { id: 'swampboat', name: '늪지 보트', icon: '🚤', seats: 3, price: 7000, mode: 'boat', landSpeed: 0.95,
    desc: '강·습지 고속 돌파(+15%)', attack: 'cannon', attackName: '관통 물대포',
    baseDmg: 22, baseCd: 1.0, baseArea: 1, baseCount: 1, maxCount: 3, color: '#4FC3F7' },
  { id: 'amphi8', name: '수륙양용 8륜차', icon: '🚙', seats: 4, price: 18000, mode: 'amphi', landSpeed: 1.0,
    desc: '전지형(강·험지) 돌파', attack: 'mortar', attackName: '광역 박격포',
    baseDmg: 30, baseCd: 1.4, baseArea: 62, baseCount: 1, maxCount: 4, color: '#A1887F' },
  { id: 'gyro', name: '자이로콥터', icon: '🚁', seats: 4, price: 35000, mode: 'fly', landSpeed: 1.1,
    desc: '절벽·강 무시 직선 비행', attack: 'laser', attackName: '연쇄 레이저',
    baseDmg: 20, baseCd: 1.0, baseArea: 220, baseCount: 3, maxCount: 7, color: '#E1BEE7' },
];
export const VEHICLE_MAP: Record<string, VehicleDef> = Object.fromEntries(VEHICLES.map((v) => [v.id, v]));
export const DEFAULT_VEHICLE = 'kickboard';

/** 5번째 보조석 (Private License) */
export const MAX_SQUAD = 5;
export function seatCount(vehicleId: string, license5: boolean) {
  return Math.min(MAX_SQUAD, (VEHICLE_MAP[vehicleId]?.seats ?? 1) + (license5 ? 1 : 0));
}

/** 기본 공격 업그레이드 (0 → 10단) */
export const VEHICLE_UPGRADE = { maxStage: 10, dmgPerStage: 0.12, cdPerStage: 0.03 };
export function vehicleUpgradeCost(stage: number) {
  return 250 * (stage + 1) * (stage + 1);
}
export function vehicleMults(stage: number) {
  return { dmg: 1 + VEHICLE_UPGRADE.dmgPerStage * stage, cd: Math.max(0.6, 1 - VEHICLE_UPGRADE.cdPerStage * stage) };
}

/** 지형별 이동 배율 */
export const TERRAIN_SPEED = {
  waterLand: 0.55, // 육상 탈것: 강·습지 -45%
  waterBoat: 1.15, // 수상/수륙양용: 둔화 무시 + 15%
  boatOnLand: 1.0,
  atvCliff: 0.7, // ATV: 언덕 돌파 (경사 감속)
};
