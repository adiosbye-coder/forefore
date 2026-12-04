import { useState } from 'react';
import { WEAPONS } from '../data/prospector_weapons';
import { PROSPECTORS } from '../engine/deckModifiers';
import { useGameStore } from '../store/useGameStore';
import { Portrait } from './Portrait';

/** v4.1 최초 시작 온보딩 — 14인 중 1명 선택 → 1조각 + 1인승 전동 킥보드 */
export function MOnboarding() {
  const choose = useGameStore((s) => s.chooseOnboarding);
  const [sel, setSel] = useState<string | null>(null);
  const p = PROSPECTORS.find((x) => x.id === sel);

  return (
    <div className="modal-backdrop onboard">
      <div className="modal onboard-modal">
        <div className="modal-kicker">FORefore v4.1 · 첫 출발</div>
        <div className="modal-title">함께할 첫 위인을 고르세요</div>
        <p className="hint">선택한 위인의 <b>1조각</b>과 기본 <b>1인승 전동 킥보드 🛴</b>가 지급됩니다. 10조각을 모으면 차고에서 탑승해 0초부터 함께 출격합니다.</p>
        <div className="onboard-grid">
          {PROSPECTORS.map((x) => (
            <button key={x.id} className={`onboard-card ${sel === x.id ? 'on' : ''}`} onClick={() => setSel(x.id)}>
              <Portrait id={x.id} size={48} />
              <span>{x.name_ko}</span>
            </button>
          ))}
        </div>
        {p && (
          <div className="onboard-pick">
            <b>{p.name_ko}</b> · ⚔ {WEAPONS[p.id]?.name}
            <div className="hint">{WEAPONS[p.id]?.desc}</div>
          </div>
        )}
        <button className="btn btn-primary btn-block" disabled={!sel} onClick={() => sel && choose(sel)}>이 위인과 출발</button>
      </div>
    </div>
  );
}
