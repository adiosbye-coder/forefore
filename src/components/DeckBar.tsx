import { useState } from 'react';
import { SYNERGIES } from '../data/game_constants';
import { FORGE, FRAGMENTS, WEAPONS, forgeCost, forgeMults } from '../data/prospector_weapons';
import { PROSPECTORS, PROSPECTOR_MAP, SLOT_LABELS } from '../engine/deckModifiers';
import { useGameStore, useMods } from '../store/useGameStore';
import { Portrait } from './Portrait';

/** v4.2 「거점 담당 (머지·부숙·Cell)」 3슬롯 + 시너지 배지 + 교체 시트 — 전장 출격은 차고 「탐험 스쿼드」 */
export function DeckBar() {
  const deck = useGameStore((s) => s.deck);
  const mods = useMods();
  const [sheetSlot, setSheetSlot] = useState<number | null>(null);

  return (
    <div className="deckbar">
      <div className="deck-role"><b>거점 담당 (머지·부숙·Cell)</b><small>전장에 나가지 않고 거점 효과만 — 전장 출격은 차고의 탐험 스쿼드</small></div>
      <div className="deck-slots">
        {[0, 1, 2].map((i) => {
          const id = deck[i];
          const p = id ? PROSPECTOR_MAP[id] : null;
          return (
            <button key={i} className={`deck-slot ${p ? '' : 'is-empty'}`} onClick={() => setSheetSlot(i)}>
              {p ? <Portrait id={p.id} size={34} /> : <div className="portrait portrait-empty" style={{ width: 34, height: 34 }}>+</div>}
              <div className="deck-slot-text">
                <span className="deck-slot-label">{SLOT_LABELS[i]}</span>
                <span className="deck-slot-name">{p ? p.name_ko : '비어 있음'}</span>
              </div>
            </button>
          );
        })}
      </div>
      <div className="synergy-row">
        {SYNERGIES.map((sy) => {
          const on = mods.activeSynergies.includes(sy.id);
          return (
            <span key={sy.id} className={`syn-badge ${on ? 'on' : ''}`} title={sy.desc}>
              {on ? '●' : '○'} {sy.name}
            </span>
          );
        })}
        {mods.peerAmp > 0 && <span className="syn-badge on amp">마르크스 증폭 +{Math.round(mods.peerAmp * 100)}%</span>}
      </div>
      {sheetSlot !== null && <DeckSheet slot={sheetSlot} onClose={() => setSheetSlot(null)} />}
    </div>
  );
}

function DeckSheet({ slot, onClose }: { slot: number; onClose: () => void }) {
  const deck = useGameStore((s) => s.deck);
  const unlocked = useGameStore((s) => s.unlocked);
  const setDeckSlot = useGameStore((s) => s.setDeckSlot);
  const unlock = useGameStore((s) => s.unlock);
  const pushToast = useGameStore((s) => s.pushToast);
  const forge = useGameStore((s) => s.forge);
  const fragments = useGameStore((s) => s.fragments);
  const forgeProspector = useGameStore((s) => s.forgeProspector);
  const mods = useMods();

  const sorted = [...PROSPECTORS].sort((a, b) => Number(unlocked.includes(b.id)) - Number(unlocked.includes(a.id)));

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-head">
          <div>
            <div className="sheet-title">거점 담당 슬롯 {slot + 1} · {SLOT_LABELS[slot]}</div>
            <div className="sheet-sub">탭하면 즉시 교체 (쿨타임 없음)</div>
          </div>
          {deck[slot] && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setDeckSlot(slot, null); onClose(); }}>슬롯 비우기</button>
          )}
        </div>
        <div className="sheet-list">
          {sorted.map((p) => {
            const owned = unlocked.includes(p.id);
            const inSlot = deck.indexOf(p.id);
            return (
              <div
                key={p.id}
                className={`pros-card ${owned ? '' : 'locked'} ${inSlot === slot ? 'current' : ''}`}
                onClick={() => {
                  if (!owned) return;
                  setDeckSlot(slot, p.id);
                  pushToast('info', `덱 교체 · 슬롯 ${slot + 1}`, [p.name_ko]);
                  onClose();
                }}
              >
                <Portrait id={p.id} size={48} />
                <div className="pros-body">
                  <div className="pros-top">
                    <span className="pros-name">{p.name_ko}</span>
                    <span className={`domain-chip ${p.domain === 'Gold' ? 'gold' : 'carbon'}`}>{p.domain}</span>
                    {inSlot >= 0 && <span className="in-slot">슬롯 {inSlot + 1}</span>}
                  </div>
                  <div className="pros-tags">{p.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>
                  <div className="pros-effect">{p.effect_ko}</div>
                  {WEAPONS[p.id] && (
                    <div className="pros-weapon">⚔ {WEAPONS[p.id].name} <small>— {WEAPONS[p.id].desc}</small></div>
                  )}
                  {(() => {
                    const st = forge[p.id] ?? 0;
                    const fm = forgeMults(st);
                    const c = forgeCost(st);
                    const g = Math.ceil(c.gold * (1 - mods.goldDiscount));
                    const have = fragments[p.id] ?? 0;
                    const complete = have >= FRAGMENTS.complete;
                    return (
                      <div className="forge-row" onClick={(e) => e.stopPropagation()}>
                        <span className="forge-stage">
                          조각 <b>{Math.min(have, FRAGMENTS.complete)}</b>/{FRAGMENTS.complete}{complete && have > FRAGMENTS.complete ? ` (+${have - FRAGMENTS.complete})` : ''}
                          {complete && <> · 단련 <b>{st}</b>/{FORGE.maxStage}단 · 위력 ×{fm.dmg.toFixed(2)} · 쿨 ×{fm.cd.toFixed(2)}</>}
                        </span>
                        {complete && (st < FORGE.maxStage ? (
                          <button className="btn btn-accent btn-xs" onClick={() => forgeProspector(p.id)}>[단련] 초과 조각 {c.frags} · {g.toLocaleString()} Gold</button>
                        ) : <span className="forge-max">최대 단련</span>)}
                      </div>
                    );
                  })()}
                </div>
                {!owned && (
                  <button
                    className="btn btn-accent btn-sm"
                    onClick={(e) => { e.stopPropagation(); unlock(p.id); pushToast('success', '테스트 해금', [p.name_ko]); }}
                  >
                    테스트 해금
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
