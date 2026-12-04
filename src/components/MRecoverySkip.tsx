import { PHASES, type PhaseId } from '../data/game_constants';
import { skipCostCg } from '../engine/deckModifiers';
import { fmtDuration, useGameStore, useMods } from '../store/useGameStore';

/** Recovery Skip — Cg 결제 전체 단축(즉시 완료) 단일 옵션만 제공 */
export function MRecoverySkip({ phase, onClose }: { phase: PhaseId; onClose: () => void }) {
  const st = useGameStore((s) => s.tending[phase]);
  const gameTime = useGameStore((s) => s.gameTime);
  const cg = useGameStore((s) => s.cg);
  const skip = useGameStore((s) => s.skipRecovery);
  const mods = useMods();
  const spec = PHASES[phase];

  if (st.recoverUntil === null) {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-title">{phase} 회복 완료</div>
          <button className="btn btn-primary btn-block" onClick={onClose}>확인</button>
        </div>
      </div>
    );
  }
  const remainMs = st.recoverUntil - gameTime;
  const remainMin = Math.ceil(remainMs / 60_000);
  const baseCost = Math.ceil(remainMin * spec.skipRatePerMin);
  const cost = skipCostCg(remainMin, spec.skipRatePerMin, mods);
  const refund = Math.floor(cost * mods.refundRate);
  const enough = cg >= cost;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${phase === 'P4' ? 'p4-glow' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-kicker">Recovery Skip</div>
        <div className="modal-title">{phase} · {spec.label}</div>
        <div className="skip-timer">{fmtDuration(remainMs)}</div>
        <div className="receipt">
          <div className="receipt-row"><span>남은 회복 시간</span><b>{remainMin}분</b></div>
          <div className="receipt-row"><span>단가</span><b>{spec.skipRatePerMin} Cg/min</b></div>
          <div className="receipt-row"><span>기본 비용</span><b>{baseCost.toLocaleString()} Cg</b></div>
          {mods.cgDiscount > 0 && (
            <div className="receipt-row discount"><span>할인 (케인스·규모의 경제)</span><b>-{Math.round(mods.cgDiscount * 100)}%</b></div>
          )}
          {refund > 0 && <div className="receipt-row discount"><span>승수 환급</span><b>+{refund.toLocaleString()} Cg</b></div>}
          <div className="receipt-row total"><span>결제</span><b>{cost.toLocaleString()} Cg</b></div>
        </div>
        <button
          className="btn btn-primary btn-block"
          disabled={!enough}
          onClick={() => { if (skip(phase)) onClose(); }}
        >
          {enough ? `${cost.toLocaleString()} Cg로 즉시 완료` : `Cg 부족 (보유 ${cg.toLocaleString()})`}
        </button>
        <button className="btn btn-ghost btn-block" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}
