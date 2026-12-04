// v4.2 생태계 위협요소 6종 + 관문 보스 2종 · 「생태 위협 도감」 정의
// 튜닝: 흡수 수치 / 상한 / 마일스톤 보너스

export type ThreatId = 'pest' | 'sludge' | 'spore' | 'drone' | 'dump' | 'ember' | 'logger' | 'firecore';
export type AbsorbStat = 'speedPct' | 'hp' | 'atkPct' | 'magnetPct';
export const THREAT_IDS: ThreatId[] = ['pest', 'sludge', 'spore', 'drone', 'dump', 'ember', 'logger', 'firecore'];
export const BOSS_IDS: ThreatId[] = ['logger', 'firecore'];

/** 영구 흡수 스탯 누적 */
export interface Absorbed { speedPct: number; hp: number; atkPct: number; magnetPct: number }
export const EMPTY_ABSORBED: Absorbed = { speedPct: 0, hp: 0, atkPct: 0, magnetPct: 0 };

/** 흡수 상한 (누적 기록 자체를 상한에서 멈춤) */
export const ABSORB_CAP: Partial<Record<AbsorbStat, number>> = { speedPct: 35, magnetPct: 40 };
export const STAT_LABEL: Record<AbsorbStat, string> = { speedPct: '이동 속도', hp: '최대 내구도', atkPct: '정화력', magnetPct: '자석 반경' };
export function fmtStat(stat: AbsorbStat, v: number) {
  if (stat === 'hp') return `+${v.toFixed(1)}`;
  return `+${v < 1 ? v.toFixed(2) : v.toFixed(1)}%`;
}

export interface ThreatDef {
  id: ThreatId;
  name: string;
  role: string;
  look: string;
  color: string;
  behavior: string;
  boss: boolean;
  /** 처치 1회 영구 흡수 (보스는 전 스탯) */
  absorb: Partial<Absorbed>;
  milestones: number[];
  /** 마일스톤 달성 보너스 (milestones 와 같은 길이, 흡수 스탯과 같은 키) */
  bonus: Partial<Absorbed>[];
  /** 출몰 구역 설명 */
  haunt: string;
}

const ALL = (k: number): Partial<Absorbed> => ({ speedPct: 0.3 * k, hp: 5 * k, atkPct: 1 * k, magnetPct: 0.3 * k });

export const THREATS: Record<ThreatId, ThreatDef> = {
  pest: {
    id: 'pest', name: '외래 해충 군집', role: '돌진형', look: '작고 빠른 보라 삼각형', color: '#8E5CD9', boss: false,
    behavior: '좁은 길목으로 대량 쇄도', absorb: { speedPct: 0.01 },
    milestones: [50, 200, 500], bonus: [{ speedPct: 0.5 }, { speedPct: 1 }, { speedPct: 2 }], haunt: '좁은 길목 구획',
  },
  sludge: {
    id: 'sludge', name: '폐수 슬러지', role: '장판형', look: '검녹색 점액 원형', color: '#2F4F3A', boss: false,
    behavior: '처치 시 3초간 감속 오염 웅덩이 생성', absorb: { hp: 0.4 },
    milestones: [50, 200, 500], bonus: [{ hp: 5 }, { hp: 10 }, { hp: 20 }], haunt: '강·습지·웅덩이 구획',
  },
  spore: {
    id: 'spore', name: '포자 기생체', role: '원거리형', look: '주황색 가시 구체', color: '#FF8A2A', boss: false,
    behavior: '거리 유지 · 직선 탄막 발사 — 덩굴 훅 최우선 타겟', absorb: { atkPct: 0.04 },
    milestones: [50, 200, 500], bonus: [{ atkPct: 0.5 }, { atkPct: 1 }, { atkPct: 2 }], haunt: '우회 언덕·돌무더기 구획',
  },
  drone: {
    id: 'drone', name: '불법 벌목 드론', role: '공중형', look: '금속 X자 프로펠러', color: '#90A4AE', boss: false,
    behavior: '강·절벽 무시 직선 추격', absorb: { hp: 0.5 },
    milestones: [50, 200, 500], bonus: [{ hp: 5 }, { hp: 10 }, { hp: 20 }], haunt: '불법 벌목 기지 구획',
  },
  dump: {
    id: 'dump', name: '무단 폐기물 더미', role: '구조물형', look: '회갈색 사각 탱크 (고정)', color: '#7D6E63', boss: false,
    behavior: '파괴 전까지 주변에 해충 지속 소환 — 우선 철거', absorb: { magnetPct: 0.05 },
    milestones: [50, 200, 500], bonus: [{ magnetPct: 1 }, { magnetPct: 2 }, { magnetPct: 4 }], haunt: '무단 폐기물 구획',
  },
  ember: {
    id: 'ember', name: '산불 불씨 정령', role: '방해형', look: '붉은 불꽃 다이아몬드', color: '#E8432B', boss: false,
    behavior: '빠른 돌진 · 접촉 시 2초간 공속 저하(과열)', absorb: { atkPct: 0.08 },
    milestones: [50, 200, 500], bonus: [{ atkPct: 0.8 }, { atkPct: 1.5 }, { atkPct: 3 }], haunt: '산불 지대 구획',
  },
  logger: {
    id: 'logger', name: '대형 벌목기', role: '관문 보스', look: '대형 기갑 실루엣', color: '#F2A516', boss: true,
    behavior: '붉은 예고선 직선 돌진 + 드론 소환', absorb: ALL(1),
    milestones: [1, 5, 15], bonus: [ALL(1), ALL(2), ALL(4)], haunt: '관문 보스 구획 (홀수 행)',
  },
  firecore: {
    id: 'firecore', name: '대형 산불핵', role: '관문 보스', look: '거대 화염구 실루엣', color: '#FF5A1F', boss: true,
    behavior: '360도 불씨 탄막 + 불씨 정령 소환', absorb: ALL(1),
    milestones: [1, 5, 15], bonus: [ALL(1), ALL(2), ALL(4)], haunt: '관문 보스 구획 (짝수 행)',
  },
};

/** 행(row 0-based) 짝/홀 → 관문 보스 종류. 1행(10번) = 대형 벌목기 */
export const bossKindOf = (row: number): ThreatId => (row % 2 === 0 ? 'logger' : 'firecore');

export function addAbsorb(a: Absorbed, d: Partial<Absorbed>, times = 1): Absorbed {
  const out = { ...a };
  for (const k of Object.keys(d) as AbsorbStat[]) {
    out[k] = out[k] + (d[k] ?? 0) * times;
    const cap = ABSORB_CAP[k];
    if (cap !== undefined) out[k] = Math.min(cap, out[k]);
  }
  return out;
}

export interface BestiaryEntry { kills: number; claimed: number }
export type Bestiary = Record<ThreatId, BestiaryEntry>;
export const freshBestiary = (): Bestiary => Object.fromEntries(THREAT_IDS.map((id) => [id, { kills: 0, claimed: 0 }])) as Bestiary;

/** 수령 가능한 마일스톤 수 */
export function claimable(id: ThreatId, e: BestiaryEntry) {
  return THREATS[id].milestones.filter((m, i) => i >= e.claimed && e.kills >= m).length;
}
