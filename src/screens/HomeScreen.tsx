import { useMemo, useState } from 'react';
import { PHASES, PHASE_ORDER, SURVIVOR, type PhaseId } from '../data/game_constants';
import { CLASSES, POWER_COLOR, POWER_LABEL, POWER_SHORT, isBossSector } from '../data/sectors_config';
import { VEHICLE_MAP, seatCount } from '../data/vehicles_mvp';
import { PHASE_HEX } from '../data/plant_art';
import { THREATS, bossKindOf } from '../data/threats';
import { forestSupport } from '../game/survivorEngine';
import { frontlineBand, frontlineSector, growthActions, sectorPreview, type GrowthAction } from '../engine/growthNav';
import { sectorRow } from '../data/sectors_config';
import { Portrait } from '../components/Portrait';
import { CfrMultLine } from '../components/CellPlant';
import { MRecoverySkip } from '../components/MRecoverySkip';
import { useLongPress } from '../components/useLongPress';
import { computeCfr, fmtDuration, maxCharges, useGameStore, useMods } from '../store/useGameStore';
import { useNav } from '../nav';

/** v4.3 [홈] = 상단 전력 요약 바 · 중앙 출격 CTA · 하단 「지금 바로 강해지기」 (스쿼드 설정은 성장 > 차고) */
export function HomeScreen() {
  const nav = useNav();
  const s = useGameStore();
  const mods = useMods();
  const [phase, setPhase] = useState<PhaseId>('P1');
  const [skipPhase, setSkipPhase] = useState<PhaseId | null>(null);

  const cls = s.explore.cls;
  const cleared = s.explore.cleared[cls];
  const front = frontlineSector(s);
  const band = frontlineBand(s, front);
  const preview = sectorPreview(s, front);
  const v = VEHICLE_MAP[s.garage.selected];
  const nSeats = seatCount(s.garage.selected, s.garage.license5);
  const actions = useMemo(
    () => growthActions(s).slice(0, 2),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.gold, s.inv, s.prem, s.garage, s.fragments, s.forge, s.deck, s.compost, s.bestiary, s.explore, s.absorbed, s.planted, s.cells],
  );
  const st = s.tending[phase];
  const recovering = st.recoverUntil !== null;
  const max = maxCharges(phase, mods);
  const forest = forestSupport(s.planted, mods);
  const cfr = computeCfr(s, mods);
  const boss = isBossSector(front);

  const go = () => nav.sortie(phase, { sector: front, autoStart: true });
  const riders = s.garage.seats.slice(0, nSeats).filter(Boolean).length;
  const run = (a: GrowthAction) => {
    const e = a.exec;
    if (!e) { nav.go(a.target); return; }
    if (e.kind === 'buy') s.buyVehicle(e.id);
    else if (e.kind === 'upgrade') s.upgradeVehicle(e.id);
    else if (e.kind === 'forge') s.forgeProspector(e.id);
    else if (e.kind === 'seat') s.setSeat(e.seat, e.id);
    else if (e.kind === 'claim') s.claimMilestone(e.id);
  };

  return (
    <div className="screen home">
      {/* 상단 전력 요약 바: 탈것 · 탑승 N/M석 · 내 숲 지원 P1~P4 */}
      <div className="power-bar">
        <button className="pb-veh" onClick={() => nav.go({ tab: 'growth', sub: 'garage', focus: `vehicle:${s.garage.selected}` })}>
          <span className="pb-ic">{v?.icon}</span>
          <span className="pb-txt"><b>{v?.name}</b><small>{s.garage.upgrade[s.garage.selected] ? `강화 ${s.garage.upgrade[s.garage.selected]}단` : '기본'}</small></span>
        </button>
        <button className="pb-seats" onClick={() => nav.go({ tab: 'growth', sub: 'garage', focus: 'squad' })}>
          <span className="pb-faces">
            {Array.from({ length: nSeats }).map((_, i) => {
              const pid = s.garage.seats[i];
              return pid ? <Portrait key={i} id={pid} size={22} /> : <span key={i} className="hs-empty">+</span>;
            })}
          </span>
          <small>탑승 <b>{riders}/{nSeats}</b>석</small>
        </button>
        <button className="pb-forest" onClick={() => nav.go({ tab: 'growth', sub: 'merge' })}>
          {PHASE_ORDER.map((p) => (
            <span key={p} className={`pf-chip ${s.planted[p] > 0 ? 'on' : ''}`} style={{ ['--ph' as string]: PHASE_HEX[p] }}>
              {p}<i>{p === 'P1' ? (forest.p1 ? `+${forest.speedPct}%` : '—') : p === 'P2' ? `${forest.pads}곳` : p === 'P3' ? `${forest.turrets}기` : forest.trees > 0 ? '수호목' : '—'}</i>
            </span>
          ))}
        </button>
      </div>
      <div className="home-summary slim" onClick={() => nav.go({ tab: 'world', sub: 'map' })}>
        <b>체급 {cls} · {CLASSES[cls].area}</b>
        <div className="hs-prog"><span style={{ width: `${cleared.length}%` }} /></div>
        <small>정화 {cleared.length}/100</small>
      </div>

      {/* 정중앙 최우선 CTA */}
      <div className="cta-wrap">
        <button data-focus="cta-sortie" className={`cta-sortie band-${band}`} disabled={recovering} onClick={go}>
          <span className="cta-main">▶ 최전선 출격</span>
          <span className="cta-sub">
            구획 {cls}-{front}
            <em className="cta-band" style={{ background: POWER_COLOR[band] }}>{POWER_SHORT[band]}</em>
            {boss && <em className="cta-boss">⚔ {THREATS[bossKindOf(sectorRow(front))].name}</em>}
          </span>
          {recovering && <span className="cta-rec">{phase} 회복 중 · {fmtDuration((st.recoverUntil ?? 0) - s.gameTime)}</span>}
        </button>
        <div className="cta-preview">🎁 {preview.join(' · ')}</div>
        <button className="cfr-mult-link" onClick={() => nav.go({ tab: 'economy', focus: 'cell-list' })}><CfrMultLine cls={cls} idx={front} compact /></button>
        <div className="cta-band-hint" style={{ color: POWER_COLOR[band] }}>상성 {POWER_LABEL[band]}</div>
        <div className="phase-chips">
          {PHASE_ORDER.map((p) => (
            <PhaseChip key={p} phase={p} on={phase === p} onPick={() => setPhase(p)} onSkip={() => setSkipPhase(p)} />
          ))}
        </div>
        <div className="hint center">Phase 선택 = 런 보상 배율 · 회복 중 Phase 는 0.5초 길게 눌러 Recovery Skip · 남은 {Math.max(0, max - st.used)}/{max} · Cell {cfr.total.toFixed(1)} g/hr</div>
      </div>

      {/* 지금 바로 강해지기 (최대 2개 · 즉시 실행/이동) */}
      <div className="boost-bar">
        <div className="bb-title">⚡ 지금 바로 강해지기</div>
        {actions.length === 0 && <div className="hint">지금 바로 가능한 성장 행동이 없습니다 — 출격해서 Gold·위인 조각을 모으세요</div>}
        {actions.map((a) => (
          <div key={a.id} className="bb-item">
            <button className="bb-go" onClick={() => nav.go(a.target)}>
              <span className="nc-icon">{a.icon}</span>
              <span className="nc-body"><b><em>{a.area}:</em> {a.text}</b>{a.sub && <small>{a.sub}</small>}</span>
            </button>
            <button className="btn btn-accent btn-sm bb-do" onClick={() => run(a)}>{a.exec ? EXEC_LABEL[a.exec.kind] : '바로 가기 ›'}<i className="red-dot" /></button>
          </div>
        ))}
      </div>

      <p className="hint center">60초 런 보상 · P1 재료(T1~T3) · Gold · Cg · 위인 조각 — Phase 보상 배율 P1 ×{SURVIVOR.phase.P1.rewardMult} ~ P4 ×{SURVIVOR.phase.P4.rewardMult}</p>
      {skipPhase && <MRecoverySkip phase={skipPhase} onClose={() => setSkipPhase(null)} />}
    </div>
  );
}

const EXEC_LABEL: Record<NonNullable<GrowthAction['exec']>['kind'], string> = { buy: '구매', upgrade: '강화', forge: '단련', seat: '탑승', claim: '수령' };

function PhaseChip({ phase, on, onPick, onSkip }: { phase: PhaseId; on: boolean; onPick: () => void; onSkip: () => void }) {
  const st = useGameStore((s) => s.tending[phase]);
  const gameTime = useGameStore((s) => s.gameTime);
  const mods = useMods();
  const max = maxCharges(phase, mods);
  const rec = st.recoverUntil !== null;
  const { pressing, handlers } = useLongPress(() => { if (rec) onSkip(); }, onPick);
  return (
    <button className={`phase-chip t-row-${phase.toLowerCase()} ${on ? 'on' : ''} ${rec ? 'rec' : ''} ${pressing && rec ? 'pressing' : ''}`} {...handlers}>
      <b>{phase}</b>
      <small>{PHASES[phase].label}</small>
      <small>{rec ? `회복 ${fmtDuration((st.recoverUntil ?? 0) - gameTime)}` : `${Math.max(0, max - st.used)}/${max} · ×${SURVIVOR.phase[phase].rewardMult}`}</small>
    </button>
  );
}
