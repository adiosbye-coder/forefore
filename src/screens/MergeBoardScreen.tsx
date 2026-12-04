import { useState } from 'react';
import { HETERO_MERGE, MAX_TIER, MERGE_RULES, MERGE_TABLE, PHASES, PHASE_ORDER, PHASE_SHORT, tierPhase } from '../data/game_constants';
import { catalystCost } from '../engine/deckModifiers';
import { computeHeteroOdds, computeOdds, isHetero } from '../engine/mergeLogic';
import { TIER_SPECIES, tierLabel, tierLabelFull } from '../data/species';
import { CellPlantPanel } from '../components/CellPlant';
import { MMergeResult } from '../components/MMergeResult';
import { useGameStore, useMods, type MergeResult, type SlotItem } from '../store/useGameStore';
import { PlantThumb } from '../components/PlantThumb';
import { tierPlant } from '../data/plant_art';
import { Dot } from '../nav';

/** MVP-03 S-06 머지 보드 */
export function MergeBoardScreen() {
  const inv = useGameStore((s) => s.inv);
  const prem = useGameStore((s) => s.prem);
  const catalyst = useGameStore((s) => s.catalyst);
  const merge = useGameStore((s) => s.merge);
  const plantDex = useGameStore((s) => s.plantDex);
  const buyCatalyst = useGameStore((s) => s.buyCatalyst);
  const showCutin = useGameStore((s) => s.showCutin);
  const pushToast = useGameStore((s) => s.pushToast);
  const mods = useMods();

  const [slots, setSlots] = useState<(SlotItem | null)[]>([null, null]);
  const [useCat, setUseCat] = useState(false);
  const [result, setResult] = useState<MergeResult | null>(null);

  const [a, b] = slots;
  const sameReady = !!a && !!b && a.tier === b.tier && a.tier < MAX_TIER;
  const hetReady = !!a && !!b && isHetero(a.tier, b.tier);
  const ready = sameReady || hetReady;
  const premInputs = (a?.premium ? 1 : 0) + (b?.premium ? 1 : 0);
  const odds = sameReady ? computeOdds(a!.tier, mods, useCat && catalyst > 0, premInputs) : null;
  const hodds = hetReady ? computeHeteroOdds(a!.tier, b!.tier, useCat && catalyst > 0) : null;

  /** 슬롯에 이미 올라간 수량을 제외한 가용량 */
  const available = (tier: number, premium: boolean) => {
    const used = slots.filter((s) => s && s.tier === tier && s.premium === premium).length;
    return (premium ? prem[tier] : inv[tier]) - used;
  };

  const pick = (tier: number, premium: boolean) => {
    if (tier >= MAX_TIER) { pushToast('info', 'T10 고목은 합성 재료가 아닙니다', ['월드 › 탐험 맵 › 정화 구획에 고목 성소로 식재']); return; }
    if (available(tier, premium) <= 0) return;
    const item = { tier, premium };
    // v4.4 같은 Phase 안이면 서로 다른 Tier 도 슬롯에 올릴 수 있음 (2단 차이까지)
    const fits = (x: SlotItem) => x.tier === tier || isHetero(x.tier, tier);
    if (!a) setSlots([item, b && fits(b) ? b : null]);
    else if (!b) setSlots(fits(a) ? [a, item] : [item, null]);
    else setSlots([item, null]);
  };

  const run = () => {
    if (!ready) return;
    const r = merge(a!, b!, useCat && catalyst > 0);
    if (!r) return;
    setSlots([null, null]);
    if (catalyst - (r.catalystUsed ? 1 : 0) <= 0) setUseCat(false);
    setResult(r);
    if (r.kind === 'great') {
      const synth = mods.members.find((m) => m.tags.includes('#합성')) ?? mods.members[0];
      if (synth) showCutin(synth.id, r.resultPremium ? '✦ PREMIUM 돌연변이' : '대성공 · 2-Tier 점프');
    } else if (r.defended) {
      const synth = mods.members.find((m) => m.tags.includes('#합성'));
      if (synth) showCutin(synth.id, '유전 촉매 공명 · 강등 방어');
    }
  };

  const catCg = catalystCost('cg', mods);
  const catGold = catalystCost('gold', mods);
  const preview = sameReady
    ? MERGE_TABLE[a!.tier].boundary
      ? `${tierLabel(a!.tier + 1)} (${tierPhase(a!.tier + 1)} 진입)`
      : tierLabel(a!.tier + 1)
    : hodds ? `T${hodds.upTier} / T${hodds.hi}` : '—';
  const dexN = Object.values(plantDex).filter((n) => n > 0).length;

  return (
    <div className="screen">
      <div className="roadmap" aria-label="4단계 진화 로드맵">
        {PHASE_ORDER.map((p, i) => {
          const tiers = PHASES[p].tiers;
          const have = tiers.reduce((x, t) => x + inv[t] + prem[t], 0);
          return (
            <div key={p} className={`rm-step ph-${p.toLowerCase()} ${have > 0 ? 'has' : ''}`}>
              <b>{p} {PHASE_SHORT[p]}</b>
              <small>{tiers.length > 1 ? `T${tiers[0]}~${tiers[tiers.length - 1]}` : `T${tiers[0]}`}</small>
              <i>{have}</i>
              {i < 3 && <span className="rm-arrow">→</span>}
            </div>
          );
        })}
      </div>
      <div className="card merge-card">
        <div className="merge-slots">
          {[0, 1].map((i) => {
            const s = slots[i];
            return (
              <button key={i} className={`m-slot ${s ? `filled ph-${tierPhase(s.tier).toLowerCase()}` : ''}`} onClick={() => setSlots(slots.map((x, j) => (j === i ? null : x)))}>
                {s ? <><PlantThumb asset={tierPlant(s.tier)} phase={tierPhase(s.tier)} size={40} /><span className="m-tier">T{s.tier}</span>{s.premium && <span className="m-prem">✦</span>}<span className="m-ph">{tierPhase(s.tier)} {PHASE_SHORT[tierPhase(s.tier)]}</span></> : <span className="m-empty">재료 {i + 1}</span>}
              </button>
            );
          })}
          <span className="m-arrow">→</span>
          <div className={`m-slot result ${sameReady && MERGE_TABLE[a!.tier].boundary ? 'boundary' : ''} ${hodds ? 'hetero' : ''}`}>
            <span className="m-tier sm">{preview}</span>
          </div>
        </div>

        <div className="cat-row">
          <label className={`toggle ${catalyst <= 0 ? 'disabled' : ''}`}>
            <input type="checkbox" checked={useCat && catalyst > 0} disabled={catalyst <= 0} onChange={(e) => setUseCat(e.target.checked)} />
            <span className="toggle-ui" />
            Evolution Catalyst 장착 <small>(실패율 -{MERGE_RULES.catalystFailCut * 100}%)</small>
          </label>
          <span className="cat-count">보유 {catalyst}</span>
        </div>

        {hodds && (
          <div className="odds hetero-odds">
            <div className="ho-title">이종 합성 · {tierLabel(hodds.lo)} + {tierLabel(hodds.hi)} <small>({hodds.diff}단 차이 · 종 무관)</small></div>
            <div className="odds-bar">
              <span className="ob ob-s" style={{ width: `${hodds.up}%` }} />
              <span className="ob ob-k" style={{ width: `${hodds.keep}%` }} />
              {hodds.down > 0 && <span className="ob ob-f" style={{ width: `${hodds.down}%` }} />}
            </div>
            <div className="odds-legend">
              <span><i className="dot s" />진화 T{hodds.upTier} <b>{hodds.up}%</b></span>
              <span><i className="dot k" />유지 T{hodds.keepTier} <b>{hodds.keep}%</b></span>
              <span><i className="dot f" />강등 T{hodds.downTier} <b>{hodds.down}%</b></span>
            </div>
            <ul className="odds-notes">{hodds.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        )}
        <div className="odds" style={hodds ? { display: 'none' } : undefined}>
          <div className="odds-bar">
            {odds ? (
              <>
                <span className="ob ob-s" style={{ width: `${odds.success}%` }} />
                <span className="ob ob-g" style={{ width: `${odds.great}%` }} />
                <span className="ob ob-f" style={{ width: `${odds.fail}%` }} />
              </>
            ) : <span className="ob ob-none" style={{ width: '100%' }} />}
          </div>
          <div className="odds-legend">
            <span><i className="dot s" />성공 {odds ? `${odds.success}%` : '-'}</span>
            <span><i className="dot g" />{odds?.boundary ? '✦ PREMIUM' : '대성공(점프)'} {odds ? `${odds.great}%` : '-'}</span>
            <span><i className="dot f" />실패 {odds ? `${odds.fail}%` : '-'}</span>
          </div>
          {odds && odds.notes.length > 0 && (
            <ul className="odds-notes">{odds.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          )}
          {!odds && <p className="hint">같은 Tier 2개 (95/5/0 · 경계 T3·T6·T9 별도) 또는 같은 Phase 안 다른 Tier 2개 (1단 차 {HETERO_MERGE[1].up}/{HETERO_MERGE[1].keep} · 2단 차 {HETERO_MERGE[2].up}/{HETERO_MERGE[2].keep}/{HETERO_MERGE[2].down})를 선택하세요</p>}
        </div>

        <button className="btn btn-primary btn-block" disabled={!ready} onClick={run}>
          {hodds ? `이종 합성 실행 · 진화 ${hodds.up}% / 유지 ${hodds.keep}% / 강등 ${hodds.down}%` : odds ? `합성 실행 · 성공 ${odds.success}% / 대성공 ${odds.great}% / 실패 ${odds.fail}%` : '합성 실행'}
        </button>
      </div>

      <div className="section-title">인벤토리 · Phase × Tier × 종 <small className="muted-sm">식물 도감 {dexN}종 등록</small></div>
      <div className="inv">
        {PHASE_ORDER.map((p) => (
          <div key={p} className={`inv-row ${p === 'P4' ? 'p4-glow' : ''}`}>
            <div className="inv-phase"><b>{p} {PHASE_SHORT[p]}</b><span>{PHASES[p].tierRange}</span></div>
            <div className="inv-cells">
              {PHASES[p].tiers.map((t) => {
                const n = available(t, false);
                const pn = available(t, true);
                return (
                  <div key={t} data-focus={`tier:${t}`} title={tierLabelFull(t)} className={`inv-cell ph-${p.toLowerCase()} ${n + pn <= 0 ? 'zero' : ''} ${t === 10 ? 't10' : ''}`} onClick={() => pick(t, n <= 0 && pn > 0)}>
                    <PlantThumb asset={tierPlant(t)} phase={p} size={34} />
                    {t < 10 && inv[t] + prem[t] >= 2 && <Dot on className="ic-dot" />}
                    <span className="ic-tier">{p} {PHASE_SHORT[p]} · T{t}</span>
                    <span className="ic-sp">{TIER_SPECIES[t]?.[0]?.name} 등 {TIER_SPECIES[t]?.length}종</span>
                    <span className="ic-n">{n}</span>
                    {pn > 0 && (
                      <button className="ic-prem" onClick={(e) => { e.stopPropagation(); pick(t, true); }}>✦{pn}</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <CellPlantPanel title="합성 결과 바로 식재" />

      <div className="card">
        <div className="card-head"><span className="card-title">상점 · Catalyst</span></div>
        <div className="btn-row">
          <button className="btn btn-accent btn-sm" onClick={() => buyCatalyst('cg')}>
            Catalyst +1 · {catCg} Cg
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => buyCatalyst('gold')}>
            Catalyst +1 · {catGold} Gold
          </button>
        </div>
        {(mods.catalystShopDiscount > 0 || mods.cgDiscount > 0 || mods.goldDiscount > 0) && (
          <p className="hint">할인 반영: 아담 스미스 / 케인스 / 규모의 경제</p>
        )}
      </div>

      {result && <MMergeResult result={result} onClose={() => setResult(null)} />}
    </div>
  );
}
