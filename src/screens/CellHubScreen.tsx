import { useState } from 'react';
import { AMAZON_SPECIES, MAX_TIER, PHASES, PHASE_ORDER, PHASE_SHORT, SURVIVOR, TIER_CFR, tierPhase, type PhaseId } from '../data/game_constants';
import { CFR_POWER } from '../data/game_constants';
import { SPECIES_TOTAL, TIER_SPECIES, tierLabel } from '../data/species';
import { CellPlantPanel } from '../components/CellPlant';
import type { ClassId } from '../data/sectors_config';
import { MRecoverySkip } from '../components/MRecoverySkip';
import { useLongPress } from '../components/useLongPress';
import { cellAvgMaturity, cellCfr, computeCfr, fmtDuration, fmtMult, maxCharges, useGameStore, useMods } from '../store/useGameStore';
import { PlantThumb } from '../components/PlantThumb';
import { phasePlant, speciesPlant } from '../data/plant_art';
import { frontlineSector } from '../engine/growthNav';
import { forestSupport } from '../game/survivorEngine';
import { useNav } from '../nav';

/** v4.2 [경제] — Cell 탄소 고정(CFR) · 숲 현황 · Tending 충전 / Recovery Skip */
export function CellHubScreen() {
  const nav = useNav();
  const onStartTending = (p: PhaseId) => nav.sortie(p, { sector: frontlineSector(useGameStore.getState()) });
  const planted = useGameStore((s) => s.planted);
  const cells = useGameStore((s) => s.cells);
  const plantDex = useGameStore((s) => s.plantDex);
  const amazon = useGameStore((s) => s.amazon);
  const cfrBuff = useGameStore((s) => s.cfrBuff);
  const gameTime = useGameStore((s) => s.gameTime);
  const carbonG = useGameStore((s) => s.carbonG);
  const mods = useMods();
  const front = useGameStore((s) => frontlineSector(s));
  const forest = forestSupport(planted, mods);
  const [skipPhase, setSkipPhase] = useState<PhaseId | null>(null);

  const cfr = computeCfr({ cells, amazon, cfrBuff, gameTime, plantDex }, mods);
  const globalMult = 1 + CFR_POWER.globalK * Math.sqrt(cfr.total);
  const cellList = Object.entries(cells)
    .map(([k, plot]) => {
      const [c, i] = k.split('-').map(Number) as [ClassId, number];
      const v = cellCfr(plot, gameTime, mods);
      const ref = CFR_POWER.sectorRef[c] ?? 80;
      return { k, c, i, plot, v, mat: cellAvgMaturity(plot, gameTime), local: Math.min(CFR_POWER.localCap, 1 + Math.min(1, v / ref)), ref };
    })
    .filter((x) => Object.values(x.plot.tiers).some((g) => g.n > 0))
    .sort((x, y) => y.v - x.v);

  return (
    <div className="screen">
      <div className="cfr-card">
        <div className="cfr-label">Cell 실시간 CFR</div>
        <div className="cfr-value">{cfr.total.toFixed(1)} <small>g/hr</small></div>
        <div className="cfr-sub">
          누적 탄소 고정 <b>{(carbonG / 1000).toFixed(3)} K-Unit</b>
          {cfr.buffPct > 0 && <span className="buff-chip">Tending 버프 +{cfr.buffPct}% · {fmtDuration(cfrBuff.until - gameTime)}</span>}
        </div>
        <div className="cfr-sub">계정 전체 보정 → 전장 공격력 <b>{fmtMult(globalMult)}</b> <small>(1 + 0.15 × √CFR)</small></div>
      </div>

      <div className="card cell-list" data-focus="cell-list">
        <div className="card-head"><span className="card-title">🗺 구획 Cell 목록</span><span className="muted-sm">홈그라운드 = 1 + min(1, 구획 CFR / 체급 기준) · 상한 ×2.00</span></div>
        {cellList.length === 0 && <div className="hint">식재된 Cell 없음 — 탐험 맵에서 구획을 고르고 심으세요</div>}
        {cellList.map((x) => (
          <div key={x.k} className="cl-row">
            <b>구획 {x.c}-{x.i}</b>
            <span className="cl-tiers">{Object.entries(x.plot.tiers).filter(([, g]) => g.n > 0).map(([t, g]) => `${tierLabel(Number(t))} ×${g.n}`).join(' · ')}</span>
            <span className="cl-v">{x.v.toFixed(1)} g/hr <small>성숙 {Math.round(x.mat * 100)}%</small></span>
            <span className="cl-m">🏡 {fmtMult(x.local)}</span>
          </div>
        ))}
        <div className="hint">Tier별 1개체 기본 CFR: {Object.entries(TIER_CFR).map(([t, v]) => `T${t} ${v}`).join(' · ')} (T10 돌연변이 143)</div>
      </div>

      <CellPlantPanel />

      <div className="card forest-card">
        <div className="card-head">
          <span className="card-title">내 숲 전체 · Cell 식재 합계</span>
          <span className="syn-pct" title={`원값 ${cfr.synergyRaw}% / 상한 ${mods.cellSynergyCapPct}%`}>
            다종 Synergy Bonus +{cfr.synergyPct}% <small>(상한 {mods.cellSynergyCapPct}%)</small>
          </span>
        </div>
        <ForestViz planted={planted} />
        <div className="forest-counts">
          {PHASE_ORDER.map((p) => (
            <div key={p} className={`fc fc-${p.toLowerCase()}`}>
              <span className="fc-phase">{p}</span>
              <span className="fc-label">{PHASE_SHORT[p]} · {PHASES[p].tierRange}</span>
              <b>{planted[p]}</b>
              <small>{cfr.byPhase[p].toFixed(0)} g/hr</small>
            </div>
          ))}
        </div>
        <div className="plant-strip">
          {PHASE_ORDER.filter((p) => p !== 'P4').map((p) => Array.from({ length: Math.min(4, planted[p]) }).map((_, i) => (
            <PlantThumb key={`${p}-${i}`} asset={phasePlant(p, i)} phase={p} size={34} />
          )))}
        </div>
        <div className="species-row">
          {AMAZON_SPECIES.map((sp) => (
            <span key={sp.id} className={`species ${amazon[sp.id] > 0 ? 'on' : ''}`} title={sp.sci}>
              <PlantThumb asset={speciesPlant(sp.id)} phase="P4" size={26} />
              {sp.ko} {amazon[sp.id] > 0 ? `×${amazon[sp.id]}` : ''}
            </span>
          ))}
        </div>
        <div className="cell-support">
          <span>P1 이속 +{forest.speedPct}% · 자석 +{forest.magnetPct}%</span><span>P2 포자 장판 {forest.pads}</span><span>P3 씨앗 터렛 {forest.turrets}</span>
          <span className={forest.trees > 0 ? 'gold' : ''}>P4 수호목 {forest.trees}</span>
        </div>
      </div>

      <details className="card plant-dex" data-focus="plant-dex">
        <summary className="card-head">
          <span className="card-title">📗 식물 도감 · 종 다양성</span>
          <span className="muted-sm">{cfr.dexN}/{SPECIES_TOTAL}종 · 5종당 Cell 시너지 +1%p</span>
        </summary>
        {PHASE_ORDER.flatMap((p) => PHASES[p].tiers).map((t) => (
          <div key={t} className="dex-row">
            <span className="dex-tier">{tierPhase(t)} {PHASE_SHORT[tierPhase(t)]} · T{t}</span>
            <div className="dex-list">
              {TIER_SPECIES[t].map((a, i) => {
                const n = plantDex[a.name] ?? 0;
                return (
                  <span key={a.name} className={`dex-sp ${n > 0 ? 'on' : ''} ${t === MAX_TIER && i < 5 ? 'amazon' : ''}`} title={n > 0 ? `${a.name} ×${n}` : '미발견'}>
                    <PlantThumb asset={a} phase={tierPhase(t)} size={30} />
                    <small>{n > 0 ? a.name : '???'}</small>
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </details>

      <div className="section-title">Tending Targets Matrix</div>
      <div className="matrix">
        {PHASE_ORDER.map((p) => (
          <TendingRow key={p} phase={p} onStart={() => onStartTending(p)} onSkip={() => setSkipPhase(p)} />
        ))}
      </div>
      <p className="hint center">IDLE 행 탭 → S-08 숲 수호 런 출격 준비 (최전선 구획 {front}) · RECOVERING 행 길게 누르기(0.5초) → Recovery Skip</p>

      {skipPhase && <MRecoverySkip phase={skipPhase} onClose={() => setSkipPhase(null)} />}
    </div>
  );
}

function TendingRow({ phase, onStart, onSkip }: { phase: PhaseId; onStart: () => void; onSkip: () => void }) {
  const st = useGameStore((s) => s.tending[phase]);
  const gameTime = useGameStore((s) => s.gameTime);
  const pushToast = useGameStore((s) => s.pushToast);
  const mods = useMods();
  const spec = PHASES[phase];
  const max = maxCharges(phase, mods);
  const recovering = st.recoverUntil !== null;
  const left = Math.max(0, max - st.used);
  const recMin = Math.round(spec.recoveryMin * mods.tendingCooldownMult);

  const { pressing, handlers } = useLongPress(
    () => { if (recovering) onSkip(); },
    () => {
      if (recovering) pushToast('info', '회복 중', ['0.5초 길게 눌러 Recovery Skip']);
      else onStart();
    },
  );

  return (
    <div
      className={`t-row t-row-${phase.toLowerCase()} ${recovering ? 'recovering' : 'idle'} ${pressing && recovering ? 'pressing' : ''}`}
      {...handlers}
    >
      <div className="t-phase">
        <span className="t-pid">{phase}</span>
        <span className="t-tiers">{spec.tierRange}</span>
      </div>
      <div className="t-body">
        <div className="t-name">
          {spec.label}
          {phase === 'P4' && <span className="core-badge">✦ 핵심 자산</span>}
        </div>
        <div className="t-meta">
          연속 {max}회 / 회복 {recMin}분 · 60초 런 보상 ×{SURVIVOR.phase[phase].rewardMult}
        </div>
        <div className="pips">
          {Array.from({ length: max }).map((_, i) => <span key={i} className={`pip ${i < left ? 'on' : ''}`} />)}
        </div>
      </div>
      <div className="t-state">
        {recovering ? (
          <>
            <span className="state-badge rec">RECOVERING</span>
            <span className="t-timer">{fmtDuration((st.recoverUntil ?? 0) - gameTime)}</span>
          </>
        ) : (
          <>
            <span className="state-badge idle">IDLE</span>
            <span className="t-timer">{left}/{max}</span>
          </>
        )}
      </div>
      {pressing && recovering && <div className="press-fill" />}
    </div>
  );
}

/** 간이 숲 시각화 — Phase 별 개체를 크기가 다른 나무 글리프로 */
function ForestViz({ planted }: { planted: Record<PhaseId, number> }) {
  const glyphs: { p: PhaseId; x: number; y: number }[] = [];
  const cap: Record<PhaseId, number> = { P1: 28, P2: 12, P3: 8, P4: 6 };
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (const p of ['P4', 'P3', 'P2', 'P1'] as PhaseId[]) {
    const n = Math.min(planted[p], cap[p]);
    for (let i = 0; i < n; i++) glyphs.push({ p, x: 8 + rnd() * 324, y: p === 'P4' ? 58 + rnd() * 10 : p === 'P3' ? 66 + rnd() * 12 : p === 'P2' ? 80 + rnd() * 10 : 92 + rnd() * 10 });
  }
  glyphs.sort((a, b) => a.y - b.y);
  return (
    <svg className="forest-viz" viewBox="0 0 340 110" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#EAF4E2" />
          <stop offset="1" stopColor="#D2E7C4" />
        </linearGradient>
      </defs>
      <rect width="340" height="110" rx="10" fill="url(#sky)" />
      <rect y="96" width="340" height="14" fill="#B9D4A3" />
      {glyphs.map((g, i) => <TreeGlyph key={i} {...g} />)}
    </svg>
  );
}

function TreeGlyph({ p, x, y }: { p: PhaseId; x: number; y: number }) {
  if (p === 'P1') return <ellipse cx={x} cy={y} rx="5" ry="3" fill="var(--color-p1)" />;
  if (p === 'P2') return <path d={`M${x} ${y} q-7 -10 -2 -18 q2 8 2 18 q0 -12 4 -18 q4 8 -4 18z`} fill="var(--color-p2)" />;
  if (p === 'P3') return (
    <g>
      <rect x={x - 1.5} y={y - 10} width="3" height="10" fill="#6D4C2F" />
      <circle cx={x} cy={y - 16} r="9" fill="var(--color-p3)" />
    </g>
  );
  return (
    <g filter="drop-shadow(0 0 3px rgba(255,215,0,.6))">
      <rect x={x - 2.5} y={y - 26} width="5" height="26" fill="#5A3B20" />
      <ellipse cx={x} cy={y - 36} rx="20" ry="13" fill="var(--color-p4)" />
      <ellipse cx={x - 8} cy={y - 40} rx="9" ry="6" fill="#2E8B4A" />
    </g>
  );
}
