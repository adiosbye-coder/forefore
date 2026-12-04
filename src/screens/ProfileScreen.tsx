import { useState } from 'react';
import { APP_VERSION } from '../data/game_constants';
import { STAT_LABEL, THREATS, THREAT_IDS, fmtStat, type AbsorbStat } from '../data/threats';
import { ThreatIcon } from '../components/ThreatIcon';
import { sfx } from '../game/audio';
import { useGameStore } from '../store/useGameStore';
import { useNav } from '../nav';

/** v4.3 [내정보] — 기록 · 설정 · 도감 요약만 (스쿼드·거점 설정은 성장 > 차고 / 경제) */
export function ProfileScreen() {
  const nav = useNav();
  const absorbed = useGameStore((s) => s.absorbed);
  const bestiary = useGameStore((s) => s.bestiary);
  const log = useGameStore((s) => s.log);
  const fxMinimal = useGameStore((s) => s.fxMinimal);
  const setFxMinimal = useGameStore((s) => s.setFxMinimal);
  const fragments = useGameStore((s) => s.fragments);
  const [muted, setMuted] = useState(sfx.muted);
  const done = Object.values(fragments).filter((f) => f >= 10).length;
  const totalKills = THREAT_IDS.reduce((a, id) => a + bestiary[id].kills, 0);
  const claimed = THREAT_IDS.reduce((a, id) => a + bestiary[id].claimed, 0);
  const maxMs = THREAT_IDS.reduce((a, id) => a + THREATS[id].milestones.length, 0);
  const F = log.forest;

  return (
    <div className="screen">
      <button className="card link-card bestiary-sum" onClick={() => nav.go({ tab: 'world', sub: 'bestiary' })}>
        <div className="card-head">
          <span className="card-title">📖 생태 도감 요약</span>
          <span className="nc-go">›</span>
        </div>
        <div className="bs-icons">
          {THREAT_IDS.map((id) => (
            <span key={id} className={bestiary[id].kills > 0 ? '' : 'unseen'}><ThreatIcon id={id} size={26} /><small>{bestiary[id].kills.toLocaleString()}</small></span>
          ))}
        </div>
        <div className="muted-sm">총 정화 {totalKills.toLocaleString()} · 마일스톤 {claimed}/{maxMs}</div>
        <div className="absorb-grid four">
          {(['speedPct', 'hp', 'atkPct', 'magnetPct'] as AbsorbStat[]).map((k) => (
            <div key={k}><small>{STAT_LABEL[k]}</small><b>{fmtStat(k, absorbed[k])}</b></div>
          ))}
        </div>
      </button>

      <div className="card">
        <div className="card-title">탐험 기록</div>
        <div className="log-mini">
          <div>출격 <b>{log.runs.sessions}</b> · 안전 복귀 <b>{log.runs.victories}</b> · 쓰러짐 <b>{log.runs.deaths}</b></div>
          <div>구획 정화 <b>{log.explore.sectorsCleared}</b> · 관문 돌파 <b>{log.explore.gatesBroken}</b> · 관문 경보 <b>{log.explore.gateAlarms}</b> · 관문 보스 <b>{log.explore.gateBosses}</b></div>
          <div>위인 조각 <b>{log.explore.fragments}</b> · 소집 완료 <b>{done}</b>인 · 필드 합류 <b>{log.explore.joins}</b> · 교체 탑승 <b>{log.explore.swaps}</b></div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">🌳 내 숲 전장 기여 (누적)</div>
        <div className="log-mini">
          <div>P3 터렛 피해 <b>{F.turretDmg.toLocaleString()}</b> · P4 충격파 <b>{F.shockCount}</b>회 ({F.shockDmg.toLocaleString()})</div>
          <div>P2 포자 둔화 <b>{F.slowed.toLocaleString()}</b>체 · 추가 피해 <b>{F.padDmg.toLocaleString()}</b></div>
          <div>비·물 복원 지면 <b>{F.wetPatches.toLocaleString()}</b>곳 · 회복 <b>{F.rainHeal.toLocaleString()}</b> HP</div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">설정</div>
        <label className="toggle">
          <input type="checkbox" checked={fxMinimal} onChange={(e) => setFxMinimal(e.target.checked)} />
          <span className="toggle-ui" /> 전장 이펙트 최소화 (2~5번 동승 위인 이펙트 추가 감쇠)
        </label>
        <label className="toggle">
          <input type="checkbox" checked={!muted} onChange={(e) => { sfx.setMuted(!e.target.checked); setMuted(!e.target.checked); }} />
          <span className="toggle-ui" /> 효과음
        </label>
        <p className="hint">스쿼드 탑승 설정 → 성장 › 차고 · 거점 담당(머지·부숙·Cell) → 경제 탭</p>
        <p className="hint">FORefore {APP_VERSION} · 상단 버전 뱃지 3회 연속 탭 → 테스트 패널</p>
      </div>
    </div>
  );
}
