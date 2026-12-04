import { useMemo } from 'react';
import { MAX_TIER, PHASES, PHASE_ORDER } from '../data/game_constants';
import { SANCTUARY, SHARED_SANCTUARIES, type ClassId } from '../data/sectors_config';
import { TIER_SPECIES, tierLabel } from '../data/species';
import { cellAvgMaturity, cellCfr, cellKey, cfrPowerMult, fmtMult, sectorReachable, useGameStore, useMods } from '../store/useGameStore';
import { PlantThumb } from './PlantThumb';

/** v4.4 구획 탄소 정화력 배수 — 전체 보정 × 구획 홈그라운드 = 최종 */
export function useCfrMult(cls: ClassId, idx: number) {
  const cells = useGameStore((s) => s.cells);
  const amazon = useGameStore((s) => s.amazon);
  const cfrBuff = useGameStore((s) => s.cfrBuff);
  const plantDex = useGameStore((s) => s.plantDex);
  const deck = useGameStore((s) => s.deck);
  // 성숙도는 분 단위로만 반영 (매 틱 재계산 방지)
  const minute = useGameStore((s) => Math.floor(s.gameTime / 60_000));
  const mods = useMods();
  return useMemo(
    () => cfrPowerMult({ cells, amazon, cfrBuff, plantDex, deck, gameTime: minute * 60_000 }, cls, idx, mods),
    [cells, amazon, cfrBuff, plantDex, deck, minute, cls, idx, mods],
  );
}

export function CfrMultLine({ cls, idx, compact = false }: { cls: ClassId; idx: number; compact?: boolean }) {
  const m = useCfrMult(cls, idx);
  return (
    <div className={`cfr-mult ${compact ? 'compact' : ''}`} title={`계정 CFR ${m.total.toFixed(1)} g/hr · 구획 CFR ${m.sector.toFixed(1)}/${m.ref} g/hr`}>
      <span className="cm-k">🌍 전체 보정 <b>{fmtMult(m.global)}</b></span>
      <span className="cm-x">×</span>
      <span className="cm-k">🏡 구획 {cls}-{idx} 홈그라운드 <b>{fmtMult(m.local)}</b></span>
      <span className="cm-x">=</span>
      <span className="cm-f">탄소 정화력 <b>{fmtMult(m.final)}</b></span>
      {!compact && (
        <div className="cm-bar" title="홈그라운드 상한 ×2.0">
          <span style={{ width: `${Math.min(100, (m.sector / m.ref) * 100)}%` }} />
          <i>구획 CFR {m.sector.toFixed(1)} / {m.ref} g/hr (홈그라운드 상한 ×2.00)</i>
        </div>
      )}
    </div>
  );
}

/** v4.4 인벤토리 → 선택 구획(Cell) 식재 패널. 인벤토리 보관분은 공격력 0 — 심어야 CFR·공격력 반영 */
export function CellPlantPanel({ title = '구획 Cell 식재' }: { title?: string }) {
  const explore = useGameStore((s) => s.explore);
  const inv = useGameStore((s) => s.inv);
  const prem = useGameStore((s) => s.prem);
  const cells = useGameStore((s) => s.cells);
  const gameTime = useGameStore((s) => s.gameTime);
  const plantToCell = useGameStore((s) => s.plantToCell);
  const plantTree = useGameStore((s) => s.plantTree);
  const mods = useMods();
  const cls = explore.cls;
  const idx = sectorReachable(explore.cleared[cls], explore.selected[cls]) ? explore.selected[cls] : 1;
  const plot = cells[cellKey(cls, idx)];
  const cfr = cellCfr(plot, gameTime, mods);
  const mat = cellAvgMaturity(plot, gameTime);
  const isCleared = explore.cleared[cls].includes(idx);
  const trees = plot?.tiers[MAX_TIER]?.n ?? 0;
  const shared = SHARED_SANCTUARIES[cls].find((x) => x.idx === idx);
  const tierRows = PHASE_ORDER.flatMap((p) => PHASES[p].tiers).filter((t) => t < MAX_TIER && inv[t] + prem[t] > 0);
  const planted = plot ? Object.entries(plot.tiers).filter(([, g]) => g.n > 0) : [];

  return (
    <div className="card cell-plant" data-focus="cell-plant">
      <div className="card-head">
        <span className="card-title">🌱 {title} · 구획 {cls}-{idx}</span>
        <span className="muted-sm">Cell CFR <b>{cfr.toFixed(1)}</b> g/hr{plot ? ` · 성숙도 ${Math.round(mat * 100)}%` : ''}</span>
      </div>
      <CfrMultLine cls={cls} idx={idx} />
      {planted.length > 0 && (
        <div className="cp-planted">
          {planted.map(([t, g]) => (
            <span key={t} className="cp-chip"><PlantThumb asset={TIER_SPECIES[Number(t)]?.[0] ?? null} phase={PHASE_ORDER.find((p) => PHASES[p].tiers.includes(Number(t)))!} size={20} />T{t} ×{g.n}</span>
          ))}
        </div>
      )}
      <div className="hint">인벤토리 보관 식물은 전투력 0 — 이 구획에 심어야 Cell 이 활성화되고 CFR·공격력이 오릅니다 (식재 직후 성숙도 50% → 시간·런 완료로 최대 100%)</div>
      {tierRows.length === 0 && inv[MAX_TIER] + prem[MAX_TIER] <= 0 && <div className="hint">심을 식물이 없습니다 — 런 보상·Nursery 수확·머지로 확보</div>}
      <div className="cp-rows">
        {tierRows.map((t) => {
          const n = inv[t] + prem[t];
          return (
            <div key={t} className="cp-row">
              <span className="cp-name">{tierLabel(t)} <small>보유 {n}</small></span>
              <button className="btn btn-ghost btn-xs" onClick={() => plantToCell(t, 1)}>1개 심기</button>
              {n > 1 && <button className="btn btn-accent btn-xs" onClick={() => plantToCell(t, n)}>전부 심기 ×{n}</button>}
            </div>
          );
        })}
        {inv[MAX_TIER] + prem[MAX_TIER] > 0 && (
          <div className="cp-row tree">
            <span className="cp-name">🌳 P4 고목 · T10 <small>보유 {inv[MAX_TIER] + prem[MAX_TIER]} · 성소 {trees}/{SANCTUARY.maxTreesPerSector}</small></span>
            <button className="btn btn-primary btn-xs" disabled={!isCleared || trees >= SANCTUARY.maxTreesPerSector} onClick={() => plantTree(idx)}>
              {isCleared ? (trees >= SANCTUARY.maxTreesPerSector ? '성소 상한' : '[고목 식재 · 성소]') : '정화 후 식재 가능'}
            </button>
          </div>
        )}
      </div>
      {shared && <div className="hint">🕊 이 구획에는 {shared.owner}의 공용 고목 성소({shared.trees}그루)가 있습니다</div>}
    </div>
  );
}
