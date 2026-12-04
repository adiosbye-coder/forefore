import { tierLabel, tierLabelFull } from '../data/species';
import { COMPOST, MAX_TIER, NURSERY, TESLA, tierPhase } from '../data/game_constants';
import { advancedSwitchCost, nurseryRate } from '../engine/deckModifiers';
import { fmtDuration, useGameStore, useMods } from '../store/useGameStore';
import { Dot } from '../nav';

const LOCK_TIP = 'P3 이상 및 고목은 부숙 투입 불가';

/** MVP-04 S-07 부숙조 & Nursery */
export function CompostNurseryScreen() {
  const inv = useGameStore((s) => s.inv);
  const compost = useGameStore((s) => s.compost);
  const nursery = useGameStore((s) => s.nursery);
  const tesla = useGameStore((s) => s.tesla);
  const gameTime = useGameStore((s) => s.gameTime);
  const compostInput = useGameStore((s) => s.compostInput);
  const setAdvanced = useGameStore((s) => s.setCompostAdvanced);
  const harvest = useGameStore((s) => s.harvestNursery);
  const overcharge = useGameStore((s) => s.activateOvercharge);
  const pushToast = useGameStore((s) => s.pushToast);
  const mods = useMods();

  const compostOn = compost.fuelMin > 0;
  const teslaOn = gameTime < tesla.activeUntil;
  const rate = nurseryRate(mods, compostOn, compost.advanced, teslaOn);
  const full = nursery.stored >= NURSERY.cap;
  const msToNext = full ? 0 : ((1 - nursery.progress) / rate.perMin) * 60_000;
  const t2Pct = Math.round((NURSERY.baseT2Chance + mods.nurseryT2BonusPp / 100) * 100);
  const burn = compost.advanced ? COMPOST.advancedBurnRate : 1;

  return (
    <div className="screen">
      {/* Nursery */}
      <div className="card nursery-card">
        <div className="card-head">
          <span className="card-title">Nursery 재료 생산</span>
          <span className={`mult-chip ${rate.totalMult > 1 ? 'on' : ''}`}>×{rate.totalMult.toFixed(2)}</span>
        </div>
        <div className="nursery-main">
          <div className="nursery-store">
            <b>{nursery.stored}</b><small>/ {NURSERY.cap}</small>
            <span>대기 재료</span>
          </div>
          <div className="nursery-prog">
            <div className="bar"><span style={{ width: `${full ? 100 : nursery.progress * 100}%` }} /></div>
            <div className="hint">{full ? '보관함 가득 — 수확하세요' : `다음 재료까지 ${fmtDuration(msToNext)}`}</div>
            <div className="mult-breakdown">
              <span>부숙 {compostOn ? `×${rate.compostMult.toFixed(1)}` : '×1.0'}</span>
              {rate.speedMult > 1 && <span>규모의 경제 ×{rate.speedMult.toFixed(2)}</span>}
              {teslaOn && <span>과충전 ×{TESLA.mult}</span>}
              {mods.nurseryYieldMult > 1 && <span>산출량 ×{mods.nurseryYieldMult.toFixed(2)}</span>}
              <span>T2 확률 {t2Pct}%</span>
            </div>
          </div>
        </div>
        <button className="btn btn-primary btn-block" disabled={nursery.stored <= 0} onClick={harvest}>
          수확 → P1 선태 · T1 / T2 {nursery.stored > 0 ? `(${nursery.stored})` : ''}
        </button>
        {mods.hasOvercharge && (
          <button
            className={`btn btn-block btn-sm ${teslaOn ? 'btn-accent' : 'btn-ghost'}`}
            disabled={teslaOn || gameTime < tesla.readyAt}
            onClick={overcharge}
          >
            {teslaOn
              ? `⚡ 과충전 가동 중 · ${fmtDuration(tesla.activeUntil - gameTime)}`
              : gameTime < tesla.readyAt
                ? `⚡ 과충전 쿨타임 ${fmtDuration(tesla.readyAt - gameTime)}`
                : `⚡ 테슬라 과충전 (${TESLA.durationMin}분 ×${TESLA.mult})`}
          </button>
        )}
      </div>

      {/* Compost */}
      <div data-focus="compost" className={`card compost-card ${compostOn ? 'on' : ''}`}>
        <div className="card-head">
          <span className="card-title">부숙조 (비연소)</span>
          <span className={`state-badge ${compostOn ? 'idle' : 'rec'}`}>{compostOn ? '가동 중' : '정지'}</span>
          <Dot on={!compostOn && [1, 2, 3, 4, 5, 6].reduce((a, t) => a + inv[t], 0) >= 3} />
        </div>
        <div className="compost-fuel">
          <div className="bar fuel"><span style={{ width: `${(compost.fuelMin / COMPOST.maxFuelMin) * 100}%` }} /></div>
          <div className="hint">
            남은 가동 {fmtDuration((compost.fuelMin / burn) * 60_000)}
            {mods.compostDurationMult > 1 && ` · 투입 가동시간 ×${mods.compostDurationMult.toFixed(2)}`}
          </div>
        </div>
        <div className="seg">
          <button className={!compost.advanced ? 'on' : ''} onClick={() => setAdvanced(false)}>기본 ×{COMPOST.multBasic.toFixed(1)}</button>
          <button className={compost.advanced ? 'on' : ''} onClick={() => setAdvanced(true)}>
            고급 ×{COMPOST.multAdvanced.toFixed(1)} {!compost.advanced && <small>({advancedSwitchCost(mods)} Gold)</small>}
          </button>
        </div>
        <p className="hint">부숙조는 CFR 을 직접 지급하지 않으며, Nursery 머지 재료 생산만 가속합니다.</p>

        <div className="section-title sm">투입 패널 · P1~P2 (T1~T6) 만 가능</div>
        <div className="compost-grid">
          {Array.from({ length: MAX_TIER }, (_, i) => i + 1).map((t) => {
            const locked = t > COMPOST.maxTier; // P3(T7~T9)·T10 원천 차단
            const n = inv[t];
            return (
              <div
                key={t}
                className={`cp-cell ph-${tierPhase(t).toLowerCase()} ${locked ? 'locked' : ''} ${!locked && n <= 0 ? 'zero' : ''}`}
                title={locked ? LOCK_TIP : `+${Math.round(COMPOST.fuelMinPerTier[t] * mods.compostDurationMult)}분 / 개`}
                onClick={() => { if (locked) pushToast('warn', '투입 불가', [LOCK_TIP]); }}
              >
                <div className="cp-top">
                  <span title={tierLabelFull(t)}>{tierLabel(t)}</span>
                  <small>{locked ? '🔒' : `보유 ${n}`}</small>
                </div>
                {locked ? (
                  <div className="cp-lock">{LOCK_TIP}</div>
                ) : (
                  <div className="cp-actions">
                    <button className="btn btn-ghost btn-xs" disabled={n <= 0} onClick={() => compostInput(t, 1)}>+1</button>
                    <button className="btn btn-ghost btn-xs" disabled={n <= 0} onClick={() => compostInput(t, n)}>전부</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
