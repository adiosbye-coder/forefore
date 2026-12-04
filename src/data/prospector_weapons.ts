// S-08 「아마존 숲 수호 런」 — 위인 14인 고유 자동 무기 + 영구 단련 테이블

export type WeaponKind =
  | 'chain' | 'aura' | 'rain' | 'orbit' | 'split' | 'boomerang' | 'roots'
  | 'scythe' | 'heal' | 'spore' | 'bell' | 'hammer' | 'multiplier' | 'hand';

export interface WeaponDef {
  prospectorId: string;
  name: string;
  desc: string;
  kind: WeaponKind;
  /** 1타 기본 위력 */
  baseDmg: number;
  /** 발동 간격(초). aura/orbit 은 적 1체당 재타격 간격 */
  baseCd: number;
  /** 범위(px) — 무기마다 의미가 다름 (반경, 연쇄 거리 등) */
  baseArea: number;
  /** 발사체·연쇄·분열 수 */
  baseCount: number;
  maxCount: number;
  color: string;
}

export const WEAPONS: Record<string, WeaponDef> = {
  tesla: { prospectorId: 'tesla', name: '연쇄 번개', desc: '가까운 적 3~6명에게 지그재그 전격 연쇄', kind: 'chain', baseDmg: 14, baseCd: 1.5, baseArea: 230, baseCount: 3, maxCount: 6, color: '#8FD3FF' },
  pasteur: { prospectorId: 'pasteur', name: '미생물 부식 오라', desc: '플레이어 주변 회전 분해 링, 접근 적 지속 피해', kind: 'aura', baseDmg: 5, baseCd: 0.3, baseArea: 64, baseCount: 1, maxCount: 1, color: '#B4E05A' },
  sejong: { prospectorId: 'sejong', name: '측우기 소나기', desc: '랜덤 적 머리 위로 광역 물기둥 낙하', kind: 'rain', baseDmg: 24, baseCd: 1.9, baseArea: 44, baseCount: 1, maxCount: 5, color: '#5EB8FF' },
  curie: { prospectorId: 'curie', name: '촉매 위성', desc: '플레이어 주위를 고속 공전하는 빛나는 구슬', kind: 'orbit', baseDmg: 9, baseCd: 0.4, baseArea: 74, baseCount: 2, maxCount: 5, color: '#9BFFE0' },
  mendel: { prospectorId: 'mendel', name: '완두콩 분열탄', desc: '적중 시 2~4개로 쪼개지는 유전 탄막', kind: 'split', baseDmg: 12, baseCd: 0.8, baseArea: 1, baseCount: 2, maxCount: 4, color: '#7CCB4A' },
  li_shizhen: { prospectorId: 'li_shizhen', name: '유도 본초 잎날', desc: '가장 가까운 적을 추적하는 고속 부메랑 잎사귀', kind: 'boomerang', baseDmg: 13, baseCd: 1.3, baseArea: 1, baseCount: 1, maxCount: 4, color: '#A5D66F' },
  wangari: { prospectorId: 'wangari', name: '그린벨트 뿌리 창', desc: '이동 방향 전방으로 솟구치는 관통 뿌리', kind: 'roots', baseDmg: 18, baseCd: 1.4, baseArea: 20, baseCount: 5, maxCount: 9, color: '#8D6E46' },
  borlaug: { prospectorId: 'borlaug', name: '황금 이삭 회전 베기', desc: '전후방 광역 호형 참격', kind: 'scythe', baseDmg: 16, baseCd: 1.2, baseArea: 86, baseCount: 2, maxCount: 4, color: '#F2C94C' },
  seacole: { prospectorId: 'seacole', name: '치유의 파동', desc: '주기적 체력 회복 + 주변 적 넉백 충격파', kind: 'heal', baseDmg: 7, baseCd: 4.5, baseArea: 125, baseCount: 1, maxCount: 1, color: '#7EF0B0' },
  carson: { prospectorId: 'carson', name: '침묵의 포자', desc: '적을 관통하며 이동 경로에 피해 장판 생성', kind: 'spore', baseDmg: 10, baseCd: 1.7, baseArea: 22, baseCount: 1, maxCount: 4, color: '#C9A0FF' },
  tolstoy: { prospectorId: 'tolstoy', name: '자연의 종소리', desc: '주기적 전체 적 둔화 + 광역 피해', kind: 'bell', baseDmg: 11, baseCd: 4.0, baseArea: 520, baseCount: 1, maxCount: 1, color: '#E8D9A8' },
  marx: { prospectorId: 'marx', name: '집단의 망치', desc: '근접 강타 + 아군 터렛 공속 일시 +30%', kind: 'hammer', baseDmg: 26, baseCd: 1.5, baseArea: 74, baseCount: 1, maxCount: 1, color: '#E06666' },
  keynes: { prospectorId: 'keynes', name: '승수 파동', desc: '파동 폭발 + 적 처치 시 Gold 추가 드롭·폭발 연쇄', kind: 'multiplier', baseDmg: 10, baseCd: 1.1, baseArea: 38, baseCount: 1, maxCount: 4, color: '#FFD166' },
  adam_smith: { prospectorId: 'adam_smith', name: '보이지 않는 손', desc: '외곽의 적을 한곳으로 모아 짓누르는 원거리 타격', kind: 'hand', baseDmg: 24, baseCd: 2.5, baseArea: 96, baseCount: 1, maxCount: 3, color: '#F5E6B8' },
};

// ── 영구 단련 (1단 → 10단) — v4.1: 완성(10조각) 이후 초과 조각 5개 + Gold ──
export const FORGE = { maxStage: 10, dmgPerStage: 0.15, cdPerStage: 0.03 };

// ── 위인 조각 ──
export const FRAGMENTS = {
  /** 소집 완료(차고 탑승 가능) 조각 수 */
  complete: 10,
  /** 단련 1단 승급당 초과 조각 */
  perForge: 5,
  /** 미완성 위인 필드 합류 공격력 보정: base + perFrag × 조각 수 */
  joinBase: 0.6,
  joinPerFrag: 0.04,
};
export function joinPowerMult(frags: number) {
  if (frags >= FRAGMENTS.complete) return 1;
  return FRAGMENTS.joinBase + FRAGMENTS.joinPerFrag * Math.max(1, frags);
}

export function forgeMults(stage: number) {
  return { dmg: 1 + FORGE.dmgPerStage * stage, cd: Math.max(0.5, 1 - FORGE.cdPerStage * stage) };
}
/** 현재 단계 → 다음 단계 비용 (초과 조각 + Gold) */
export function forgeCost(stage: number) {
  return { gold: 300 * (stage + 1), frags: FRAGMENTS.perForge };
}

// ── v4.4 위인 14인 「4대 역할군」 메타데이터 (교체 모달 · 차고 비교 UI) ──
export type RoleId = 'burst' | 'clear' | 'sustain' | 'farm';
export const ROLES: Record<RoleId, { name: string; short: string; icon: string; color: string; desc: string }> = {
  burst: { name: '관문 폭딜', short: '단일 화력', icon: '🎯', color: '#FF7A59', desc: '관문·보스 같은 단단한 대상을 빠르게 무너뜨림' },
  clear: { name: '광역 정리', short: '다수 제압', icon: '⚡', color: '#6EC6FF', desc: '몰려오는 위협요소 떼를 한 번에 정리' },
  sustain: { name: '복원·생존', short: '회복/녹화/둔화', icon: '💚', color: '#7EE08A', desc: '내구도 회복·지면 녹화·둔화로 오래 버팀' },
  farm: { name: '자원 파밍', short: '수급/약화', icon: '🪙', color: '#FFD166', desc: 'Gold·재료 수급을 늘리거나 적을 약화' },
};
export interface ProspectorRole {
  role: RoleId;
  /** 무기 공격 형태 */
  form: string;
  /** 사거리(px) — 비교용 대략값 */
  range: number;
  /** 특수 효과 1줄 */
  special: string;
}
export const PROSPECTOR_ROLES: Record<string, ProspectorRole> = {
  wangari: { role: 'burst', form: '전방 관통 뿌리 창', range: 300, special: '관통 뿌리 — 일직선 위 모든 적 동시 타격' },
  marx: { role: 'burst', form: '근접 강타', range: 74, special: '강타 시 아군 터렛 공속 +30% (일시)' },
  borlaug: { role: 'burst', form: '전후방 호형 참격', range: 86, special: '양방향 광역 참격 — 근접 폭딜' },
  tesla: { role: 'clear', form: '지그재그 연쇄 전격', range: 230, special: '3~6체 연쇄 — 떼 정리 최강' },
  mendel: { role: 'clear', form: '분열 탄막', range: 360, special: '적중 시 2~4개로 분열' },
  curie: { role: 'clear', form: '공전 위성 구슬', range: 74, special: '주위 공전 — 접근하는 적 상시 타격' },
  sejong: { role: 'sustain', form: '광역 물기둥 낙하', range: 340, special: '비 → 지면 녹화 · 녹화 지면 위 초당 HP 회복' },
  seacole: { role: 'sustain', form: '치유 파동', range: 125, special: '주기적 내구도 회복 + 넉백' },
  carson: { role: 'sustain', form: '관통 포자 · 피해 장판', range: 320, special: '이동 경로에 포자 장판 — 둔화·지속 피해' },
  tolstoy: { role: 'sustain', form: '전체 종소리 파동', range: 520, special: '넉백 파동 + 전체 둔화' },
  adam_smith: { role: 'farm', form: '원거리 집결 타격', range: 420, special: 'Gold 획득 +20%' },
  keynes: { role: 'farm', form: '승수 폭발 파동', range: 200, special: '오버타임 보상 +25% · 처치 시 Gold 추가 드롭' },
  li_shizhen: { role: 'farm', form: '유도 부메랑 잎날', range: 220, special: 'P1 재료 추가 드롭 (드롭률 ×1.5)' },
  pasteur: { role: 'farm', form: '미생물 부식 오라', range: 64, special: '오라 안 적 방어 약화 (받는 피해 +15%)' },
};
/** 전장 특수 효과 수치 (survivorEngine 적용) */
export const ROLE_EFFECTS = { smithGold: 0.2, keynesOvertime: 0.25, lishizhenSeed: 1.5, pasteurVuln: 0.15 };

const AREA_W = new Set<WeaponKind>(['rain', 'scythe', 'hammer', 'bell', 'heal', 'multiplier', 'hand', 'aura', 'roots']);
/** 초당 예상 피해(DPS) — 기본 상태 · 단련/조각 보정 포함 (비교용 추정치) */
export function weaponDps(pid: string, forge = 0, frags = FRAGMENTS.complete) {
  const w = WEAPONS[pid];
  if (!w) return 0;
  const f = forgeMults(forge);
  const per = w.kind === 'aura' ? 2 : w.baseCount;
  const area = AREA_W.has(w.kind) ? 1.6 : 1;
  return (w.baseDmg * f.dmg * joinPowerMult(frags) * per * area) / (w.baseCd * f.cd);
}
export function rangeLabel(px: number) {
  return px <= 130 ? '근접' : px <= 260 ? '중거리' : '원거리';
}
