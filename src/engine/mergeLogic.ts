import { HETERO_MERGE, MAX_TIER, MERGE_RULES, MERGE_TABLE, P1_REWARD_TIERS, S08, tierPhase } from '../data/game_constants';
import type { DeckModifiers } from './deckModifiers';

export interface MergeOdds {
  tier: number;
  boundary: boolean;
  success: number;
  great: number;
  fail: number;
  notes: string[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** 정본 확률 + 멘델/퀴리/Catalyst/Premium 재료 보정 */
export function computeOdds(tier: number, mods: DeckModifiers, catalyst: boolean, premiumInputs: number): MergeOdds | null {
  const row = MERGE_TABLE[tier];
  if (!row) return null;
  let great = row.great;
  let fail = row.fail;
  const notes: string[] = [];

  if (!row.boundary) {
    if (mods.greatJumpBonusPp > 0) {
      great += mods.greatJumpBonusPp;
      notes.push(`멘델 · 2-Tier 점프 대성공 +${r1(mods.greatJumpBonusPp)}%p`);
    }
  } else {
    if (mods.premiumMult > 1) {
      great *= mods.premiumMult;
      notes.push(`멘델 · ✦ PREMIUM 돌연변이 ×${r1(mods.premiumMult)}`);
    }
    if (mods.boundaryFailReducePp > 0) {
      const cut = Math.min(fail, mods.boundaryFailReducePp);
      fail -= cut;
      notes.push(`퀴리 · 경계 실패율 -${r1(cut)}%p`);
    }
    if (premiumInputs > 0) {
      const cut = Math.min(fail, MERGE_RULES.premiumInputFailCutPp * premiumInputs);
      fail -= cut;
      notes.push(`✦ PREMIUM 재료 ${premiumInputs}개 · 실패율 -${r1(cut)}%p`);
    }
  }
  if (catalyst && fail > 0) {
    const before = fail;
    fail *= 1 - MERGE_RULES.catalystFailCut;
    notes.push(`Catalyst · 실패율 ${r1(before)}% → ${r1(fail)}%`);
  }
  if (row.boundary && mods.demotionDefense > 0) {
    notes.push(`#합성 공명 · 실패 시 강등 ${Math.round(mods.demotionDefense * 100)}% 방어`);
  }
  great = Math.min(great, 100 - fail);
  const success = 100 - great - fail;
  return { tier, boundary: row.boundary, success: r1(success), great: r1(great), fail: r1(fail), notes };
}

export type MergeKind = 'great' | 'success' | 'fail';
export interface MergeOutcome {
  kind: MergeKind;
  inputTier: number;
  /** 결과로 얻은 Tier (실패 시 강등/방어로 돌려받은 Tier) */
  resultTier: number;
  resultPremium: boolean;
  defended: boolean;
  boundary: boolean;
}

export function rollMerge(odds: MergeOdds, mods: DeckModifiers, rng: () => number = Math.random): MergeOutcome {
  const t = odds.tier;
  const roll = rng() * 100;
  if (roll < odds.great) {
    if (odds.boundary) {
      return { kind: 'great', inputTier: t, resultTier: t + 1, resultPremium: true, defended: false, boundary: true };
    }
    return { kind: 'great', inputTier: t, resultTier: Math.min(MAX_TIER, t + MERGE_RULES.sameTierJump), resultPremium: false, defended: false, boundary: false };
  }
  if (roll < odds.great + odds.success) {
    return { kind: 'success', inputTier: t, resultTier: t + 1, resultPremium: false, defended: false, boundary: odds.boundary };
  }
  // 실패: 기본은 재료 2개 소멸 후 T-1 1개로 강등. #합성 공명 방어 시 T 1개 보존.
  const defended = rng() < mods.demotionDefense;
  return {
    kind: 'fail', inputTier: t,
    resultTier: defended ? t : Math.max(1, t - 1),
    resultPremium: false, defended, boundary: odds.boundary,
  };
}

/**
 * S-08 보상 드롭 Tier 결정. FROZEN: 어떤 Phase 를 플레이해도 반드시 P1-T1/T2/T3 만 반환.
 */
export function rollS08DropTier(mods: DeckModifiers, rng: () => number = Math.random): 1 | 2 | 3 {
  const bonus = mods.s08T23BonusPp;
  const w2 = S08.dropWeights[2] + bonus * 0.6;
  const w3 = S08.dropWeights[3] + bonus * 0.4;
  const w1 = Math.max(5, S08.dropWeights[1] - bonus);
  const total = w1 + w2 + w3;
  const r = rng() * total;
  const tier: number = r < w1 ? 1 : r < w1 + w2 ? 2 : 3;
  return clampP1Tier(tier);
}

/** 방어적 가드 — P1 범위 밖 Tier 가 들어오면 T1 로 강제 */
export function clampP1Tier(tier: number): 1 | 2 | 3 {
  return (P1_REWARD_TIERS as readonly number[]).includes(tier) ? (tier as 1 | 2 | 3) : 1;
}

// ── v4.4 같은 Phase 이종 Tier 합성 (종 무관) ──
export interface HeteroOdds {
  lo: number; hi: number; diff: 1 | 2;
  /** 높은 쪽+1 진화 / 높은 쪽 유지 / 높은 쪽 1단 강등 (%) */
  up: number; keep: number; down: number;
  upTier: number; keepTier: number; downTier: number;
  notes: string[];
}
/** 같은 Phase 안의 서로 다른 Tier 2개인지 */
export function isHetero(a: number, b: number) {
  return a !== b && tierPhase(a) === tierPhase(b) && Math.abs(a - b) <= 2 && Math.max(a, b) < MAX_TIER;
}
export function computeHeteroOdds(a: number, b: number, catalyst: boolean): HeteroOdds | null {
  if (!isHetero(a, b)) return null;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const diff = (hi - lo) as 1 | 2;
  const row = HETERO_MERGE[diff];
  let { up, keep, down } = row;
  const notes: string[] = [`${diff}단 차이 · 낮은 쪽(T${lo}) 소모`];
  if (catalyst && down > 0) {
    const cut = down * MERGE_RULES.catalystFailCut;
    notes.push(`Catalyst · 강등 ${down}% → ${down - cut}%`);
    down -= cut; keep += cut;
  }
  return { lo, hi, diff, up, keep, down, upTier: Math.min(MAX_TIER, hi + 1), keepTier: hi, downTier: Math.max(1, hi - 1), notes };
}
export type HeteroKind = 'up' | 'keep' | 'down';
export function rollHetero(o: HeteroOdds, rng: () => number = Math.random): { kind: HeteroKind; resultTier: number } {
  const r = rng() * 100;
  if (r < o.up) return { kind: 'up', resultTier: o.upTier };
  if (r < o.up + o.keep) return { kind: 'keep', resultTier: o.keepTier };
  return { kind: 'down', resultTier: o.downTier };
}
