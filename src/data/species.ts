// v4.4 식물 종(Species) × Tier 풀 — plant_assets.ts(자동 생성) 실제 이미지를 Tier별로 배정
// P1 15종 → T1~T3 각 5종 · P2 15종 → T4~T6 각 5종 · P3 18종 → T7~T9 각 6종 · P4 24종 → T10 (아마존 대표 5종 우선)
import { PHASES, PHASE_SHORT, tierPhase } from './game_constants';
import { PLANT_ASSETS, type PlantAsset } from './plant_assets';

/** 아마존 대표 5종 (도감·T10 풀 앞쪽 우선 표시) */
const AMAZON_FIRST = ['마호가니', '브라질너트', '케이바', '케드레라', '이리아르테'];

function buildPools(): Record<number, PlantAsset[]> {
  const out: Record<number, PlantAsset[]> = {};
  for (const p of ['P1', 'P2', 'P3'] as const) {
    const list = PLANT_ASSETS[p];
    const tiers = PHASES[p].tiers;
    const per = Math.ceil(list.length / tiers.length);
    tiers.forEach((t, i) => { out[t] = list.slice(i * per, (i + 1) * per); });
  }
  // T10: 실제 아마존 식재나무(24종)만 — 「고목 4xxx」 일러스트는 전장 수호목·성소 전용
  const trees = PLANT_ASSETS.P4.filter((a) => !a.name.startsWith('고목 '));
  const first = AMAZON_FIRST.map((n) => trees.find((a) => a.name.includes(n))).filter((a): a is PlantAsset => !!a);
  out[10] = [...first, ...trees.filter((a) => !first.includes(a))];
  return out;
}

export const TIER_SPECIES: Record<number, PlantAsset[]> = buildPools();
/** 전체 종 수 (도감 분모) */
export const SPECIES_TOTAL = Object.values(TIER_SPECIES).reduce((a, l) => a + l.length, 0);

/** Tier 대표 종 (풀 첫 번째) */
export function tierRep(t: number): PlantAsset | null {
  return TIER_SPECIES[t]?.[0] ?? null;
}
/** 짧은 표기: `P1 선태 · T1` */
export function tierLabel(t: number) {
  const p = tierPhase(t);
  return `${p} ${PHASE_SHORT[p]} · T${t}`;
}
/** 전체 표기: `P1 선태 · T1 (물이끼 등 5종)` */
export function tierLabelFull(t: number) {
  const pool = TIER_SPECIES[t] ?? [];
  return `${tierLabel(t)} (${pool[0]?.name ?? '—'} 등 ${pool.length}종)`;
}
/** 합성·드롭 결과 종 추첨 (Tier 풀에서 균등) */
export function rollSpecies(t: number, rng: () => number = Math.random): PlantAsset | null {
  const pool = TIER_SPECIES[t];
  if (!pool?.length) return null;
  return pool[Math.floor(rng() * pool.length)];
}
/** 종 이름 → Tier */
export const SPECIES_TIER: Record<string, number> = Object.fromEntries(
  Object.entries(TIER_SPECIES).flatMap(([t, l]) => l.map((a) => [a.name, Number(t)])),
);
/** 종 다양성 시너지: 도감 등록 종 5종당 Cell 시너지 +1%p (Cell 시너지 상한 안에서) */
export const DEX_SYNERGY_PER = 5;
