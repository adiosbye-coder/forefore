// v4.2 식물 이미지 매핑 헬퍼 — plant_assets.ts(자동 생성) 기반
import { AMAZON_SPECIES, PHASES, tierPhase, type PhaseId } from './game_constants';
import { PLANT_ASSETS, type PlantAsset } from './plant_assets';

/** 한글 폴더·파일명 → 안전한 URL (encodeURI) */
export function plantUrl(a: PlantAsset) {
  return `${import.meta.env.BASE_URL}assets/plant/${encodeURI(a.file)}`;
}

/** 로드 실패 시 Phase 기본 아이콘 */
export const PHASE_ICON: Record<PhaseId, string> = { P1: '🌱', P2: '🌿', P3: '🌳', P4: '🌲' };
/** 캔버스·테두리용 Phase 색 (CSS 변수와 동일 톤) */
export const PHASE_HEX: Record<PhaseId, string> = { P1: '#98C880', P2: '#5FA463', P3: '#2E7D32', P4: '#E0B021' };

/** Phase 내 i번째 식물 (순환) */
export function phasePlant(p: PhaseId, i: number): PlantAsset | null {
  const list = PLANT_ASSETS[p];
  return list.length ? list[((i % list.length) + list.length) % list.length] : null;
}

/** Tier 대표 식물: Phase 목록을 Tier 수만큼 균등 분할해 앞쪽 대표 선택 (T1 물이끼 · T4 고사리 …) */
export function tierPlant(tier: number): PlantAsset | null {
  const p = tierPhase(tier);
  const tiers = PHASES[p].tiers;
  const list = PLANT_ASSETS[p];
  if (!list.length) return null;
  const k = tiers.indexOf(tier);
  if (p === 'P4') return list.find((a) => a.cutout) ?? list[0];
  return list[Math.floor((Math.max(0, k) / tiers.length) * list.length)];
}

/** 아마존 자생 5종 → 실제 식재나무 이미지 (이름 매칭, 없으면 4xxx 고목 일러스트) */
const SPECIES_MATCH: Record<string, string> = {
  mahogany: '마호가니', brazil_nut: '브라질너트', kapok: '케이바', cedrela: '케드레라', acai: '이리아르테',
};
export function speciesPlant(id: string): PlantAsset | null {
  const key = SPECIES_MATCH[id];
  const list = PLANT_ASSETS.P4;
  const hit = key ? list.find((a) => a.name.includes(key)) : undefined;
  if (hit) return hit;
  const cut = list.filter((a) => a.cutout);
  const i = Math.max(0, AMAZON_SPECIES.findIndex((s) => s.id === id));
  return cut[i % Math.max(1, cut.length)] ?? list[0] ?? null;
}
/** 전장 수호목용 투명 배경 고목 (식재된 아마존 종 수만큼 순환) */
export function guardianTree(i: number): PlantAsset | null {
  const cut = PLANT_ASSETS.P4.filter((a) => a.cutout);
  return cut.length ? cut[(i * 5 + 5) % cut.length] : phasePlant('P4', i);
}

export function plantCounts() {
  return { P1: PLANT_ASSETS.P1.length, P2: PLANT_ASSETS.P2.length, P3: PLANT_ASSETS.P3.length, P4: PLANT_ASSETS.P4.length };
}
