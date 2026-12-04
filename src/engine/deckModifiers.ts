import data from '../data/prospectors_mvp.json';
import {
  CELL, COMPOST, MAX_DISCOUNT, S08, SHOP, SYNERGY_VALUES, TESLA,
  type SynergyId,
} from '../data/game_constants';

export interface Prospector {
  id: string;
  name_ko: string;
  name_en: string;
  portrait: string;
  domain: 'Carbon' | 'Gold';
  tags: string[];
  color: string;
  effect_ko: string;
  quote_ko: string;
  params: Record<string, number>;
}

export const PROSPECTORS: Prospector[] = data.prospectors as unknown as Prospector[];
export const PROSPECTOR_MAP: Record<string, Prospector> = Object.fromEntries(PROSPECTORS.map((p) => [p.id, p]));
export const INITIAL_UNLOCKED: string[] = data.initial_unlocked;
export const SLOT_LABELS = ['숲·텐딩', '합성·촉매', '부숙·생산'];

/** 마르크스 증폭 대상에서 제외되는 파라미터 (정수/플래그/증폭 자체) */
const NON_AMP = new Set(['tendingChargesBonus', 'overcharge', 'peerAmp']);

export interface DeckModifiers {
  members: Prospector[];
  tagCounts: Record<string, number>;
  activeSynergies: SynergyId[];
  peerAmp: number;
  // 합성
  greatJumpBonusPp: number;
  premiumMult: number;
  boundaryFailReducePp: number;
  demotionDefense: number;
  // 부숙·Nursery
  compostDurationMult: number;
  compostNurseryBonus: number;
  compostDoubleChance: number;
  nurseryYieldMult: number;
  nurserySpeedMult: number;
  nurseryT2BonusPp: number;
  hasOvercharge: boolean;
  // S-08
  s08T23BonusPp: number;
  perfectHalf: number;
  comboCap: number;
  magnetMult: number;
  // Cell
  cellSynergyCapPct: number;
  p13CfrMult: number;
  p4CfrMult: number;
  tendingCooldownMult: number;
  tendingChargesBonus: number;
  // 재화
  cgDiscount: number;
  goldDiscount: number;
  catalystShopDiscount: number;
  refundRate: number;
}

export function computeModifiers(deck: (string | null)[]): DeckModifiers {
  const members = deck.filter((id): id is string => !!id && !!PROSPECTOR_MAP[id]).map((id) => PROSPECTOR_MAP[id]);
  const full = deck.length === 3 && members.length === 3;

  let peerAmp = 0;
  if (full) for (const m of members) peerAmp = Math.max(peerAmp, m.params.peerAmp ?? 0);

  const sum: Record<string, number> = {};
  for (const m of members) {
    const isAmpSource = (m.params.peerAmp ?? 0) > 0;
    for (const [k, v] of Object.entries(m.params)) {
      const amp = NON_AMP.has(k) || isAmpSource ? 1 : 1 + peerAmp;
      sum[k] = (sum[k] ?? 0) + v * amp;
    }
  }
  const g = (k: string) => sum[k] ?? 0;

  const tagCounts: Record<string, number> = {};
  for (const m of members) for (const t of m.tags) tagCounts[t] = (tagCounts[t] ?? 0) + 1;

  const activeSynergies: SynergyId[] = [];
  if ((tagCounts['#합성'] ?? 0) >= 2) activeSynergies.push('resonance');
  if ((tagCounts['#부숙'] ?? 0) >= 2) activeSynergies.push('ferment');
  if ((tagCounts['#생태'] ?? 0) >= 2) activeSynergies.push('rainforest');
  if (members.filter((m) => m.tags.includes('#경제') || m.tags.includes('#생산')).length >= 2) activeSynergies.push('scale');
  const on = (id: SynergyId) => activeSynergies.includes(id);

  return {
    members,
    tagCounts,
    activeSynergies,
    peerAmp,
    greatJumpBonusPp: g('greatJumpBonusPp'),
    premiumMult: 1 + g('premiumBonus'),
    boundaryFailReducePp: g('boundaryFailReducePp'),
    demotionDefense: on('resonance') ? SYNERGY_VALUES.resonanceDefense : 0,
    compostDurationMult: 1 + g('compostDurationBonus'),
    compostNurseryBonus: g('compostNurseryBonus'),
    compostDoubleChance: on('ferment') ? SYNERGY_VALUES.fermentDouble : 0,
    nurseryYieldMult: 1 + g('nurseryYieldBonus'),
    nurserySpeedMult: 1 + (on('scale') ? SYNERGY_VALUES.scaleNurserySpeed : 0),
    nurseryT2BonusPp: g('nurseryT2BonusPp'),
    hasOvercharge: g('overcharge') > 0,
    s08T23BonusPp: g('s08T23BonusPp'),
    perfectHalf: S08.perfectHalfBase + g('perfectWindowBonus'),
    magnetMult: 1 + g('magnetBonus'),
    comboCap: on('rainforest') ? S08.comboCapRainforest : S08.comboCapBase,
    cellSynergyCapPct: CELL.synergyCapPct + g('cellSynergyCapBonusPp'),
    p13CfrMult: 1 + g('p13CfrBonus'),
    p4CfrMult: 1 + g('p4CfrBonus'),
    tendingCooldownMult: Math.max(0.3, 1 - g('tendingCooldownReduce')),
    tendingChargesBonus: Math.floor(g('tendingChargesBonus')),
    cgDiscount: Math.min(MAX_DISCOUNT, g('cgDiscount') + (on('scale') ? SYNERGY_VALUES.scaleDiscount : 0)),
    goldDiscount: Math.min(MAX_DISCOUNT, on('scale') ? SYNERGY_VALUES.scaleDiscount : 0),
    catalystShopDiscount: g('catalystShopDiscount'),
    refundRate: g('refundRate'),
  };
}

// ── 비용 계산 ──
export function skipCostCg(remainingMin: number, ratePerMin: number, mods: DeckModifiers): number {
  return Math.max(1, Math.ceil(remainingMin * ratePerMin * (1 - mods.cgDiscount)));
}
export function catalystCost(currency: 'cg' | 'gold', mods: DeckModifiers): number {
  if (currency === 'cg') {
    const d = Math.min(MAX_DISCOUNT, mods.cgDiscount + mods.catalystShopDiscount);
    return Math.ceil(SHOP.catalystCg * (1 - d));
  }
  const d = Math.min(MAX_DISCOUNT, mods.goldDiscount + mods.catalystShopDiscount);
  return Math.ceil(SHOP.catalystGold * (1 - d));
}
export function advancedSwitchCost(mods: DeckModifiers): number {
  return Math.ceil(COMPOST.advancedSwitchGold * (1 - mods.goldDiscount));
}

/** Nursery 생산 속도 (개/게임분) + 배수 내역 */
export function nurseryRate(mods: DeckModifiers, compostOn: boolean, advanced: boolean, teslaOn: boolean) {
  const compostMult = compostOn ? (advanced ? COMPOST.multAdvanced : COMPOST.multBasic) + mods.compostNurseryBonus : 1;
  const teslaMult = teslaOn ? TESLA.mult : 1;
  const totalMult = compostMult * mods.nurserySpeedMult * teslaMult;
  return { perMin: 0.1 * totalMult, compostMult, teslaMult, speedMult: mods.nurserySpeedMult, totalMult };
}
