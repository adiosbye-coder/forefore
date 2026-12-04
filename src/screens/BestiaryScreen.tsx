import { ThreatIcon } from '../components/ThreatIcon';
import { ABSORB_CAP, STAT_LABEL, THREATS, THREAT_IDS, claimable, fmtStat, type AbsorbStat, type ThreatId } from '../data/threats';
import { hauntSector } from '../engine/growthNav';
import { useGameStore } from '../store/useGameStore';
import { Dot, useNav } from '../nav';

const STATS: AbsorbStat[] = ['speedPct', 'hp', 'atkPct', 'magnetPct'];

/** v4.2 「생태 위협 도감 (생태 기록부)」 */
export function BestiaryScreen() {
  const bestiary = useGameStore((s) => s.bestiary);
  const absorbed = useGameStore((s) => s.absorbed);
  const explore = useGameStore((s) => s.explore);
  const claim = useGameStore((s) => s.claimMilestone);
  const nav = useNav();

  return (
    <div className="screen">
      <div className="card absorb-card">
        <div className="card-head">
          <span className="card-title">📖 생태 기록부 · 영구 흡수 스탯</span>
          <span className="muted-sm">위협요소를 정화할수록 영구 누적</span>
        </div>
        <div className="absorb-grid four">
          {STATS.map((k) => (
            <div key={k}>
              <small>{STAT_LABEL[k]}{ABSORB_CAP[k] !== undefined ? ` (상한 ${ABSORB_CAP[k]}%)` : ''}</small>
              <b>{fmtStat(k, absorbed[k])}</b>
            </div>
          ))}
        </div>
      </div>

      <div className="bestiary">
        {THREAT_IDS.map((id) => (
          <ThreatCard
            key={id} id={id} kills={bestiary[id].kills} claimed={bestiary[id].claimed}
            onClaim={() => claim(id)}
            haunt={hauntSector({ explore }, id)}
            onHaunt={(sector) => nav.sortie('P1', { sector })}
          />
        ))}
      </div>
      <p className="hint center">[출몰 구역 바로가기] → 해당 위협요소가 자주 나오는 구획을 선택하고 출격 준비 화면으로 이동합니다</p>
    </div>
  );
}

function ThreatCard({ id, kills, claimed, onClaim, haunt, onHaunt }: { id: ThreatId; kills: number; claimed: number; onClaim: () => void; haunt: number | null; onHaunt: (s: number) => void }) {
  const d = THREATS[id];
  const ms = d.milestones;
  const can = claimable(id, { kills, claimed }) > 0;
  const next = ms[Math.min(claimed, ms.length - 1)];
  const prev = claimed > 0 ? ms[claimed - 1] : 0;
  const done = claimed >= ms.length;
  const pct = done ? 100 : Math.min(100, ((kills - prev) / Math.max(1, next - prev)) * 100);
  // 이 위협에서 얻은 누적 흡수 (처치 + 수령 마일스톤)
  const contrib: Partial<Record<AbsorbStat, number>> = {};
  for (const [k, v] of Object.entries(d.absorb) as [AbsorbStat, number][]) contrib[k] = (contrib[k] ?? 0) + v * kills;
  for (let i = 0; i < claimed; i++) for (const [k, v] of Object.entries(d.bonus[i]) as [AbsorbStat, number][]) contrib[k] = (contrib[k] ?? 0) + v;
  const unit = d.boss ? '회' : '마리';
  const absorbLine = d.boss ? '전 스탯 보너스 + 대량 위인 조각' : Object.entries(d.absorb).map(([k, v]) => `${STAT_LABEL[k as AbsorbStat]} +${v}${k === 'hp' ? '' : '%'}`).join(' · ');

  return (
    <div data-focus={`threat:${id}`} className={`threat-card ${d.boss ? 'boss' : ''} ${kills > 0 ? '' : 'unseen'}`}>
      <div className="tc-head">
        <ThreatIcon id={id} size={48} />
        <div className="tc-title">
          <b>{d.name}</b>
          <span className="tc-role" style={{ background: d.color }}>{d.role}</span>
          <small>{d.look}</small>
        </div>
        <div className="tc-kills"><b>{kills.toLocaleString()}</b><small>정화</small></div>
      </div>
      <div className="tc-behavior">⚡ {d.behavior}</div>
      <div className="tc-absorb">
        <span>정화 1{unit}당 · {absorbLine}</span>
        <b>현재 흡수 {Object.entries(contrib).map(([k, v]) => `${STAT_LABEL[k as AbsorbStat]} ${fmtStat(k as AbsorbStat, Math.min(ABSORB_CAP[k as AbsorbStat] ?? Infinity, v ?? 0))}`).join(' · ') || '—'}</b>
      </div>
      <div className="tc-ms">
        <div className="tc-bar"><span style={{ width: `${pct}%` }} /></div>
        <div className="tc-ticks">
          {ms.map((m, i) => (
            <span key={m} className={i < claimed ? 'got' : kills >= m ? 'ready' : ''}>{i < claimed ? '✓ ' : ''}{m}{unit}</span>
          ))}
        </div>
      </div>
      <div className="btn-row">
        <button className="btn btn-accent btn-xs" disabled={!can} onClick={onClaim}>
          {done ? '마일스톤 모두 수령' : can
            ? `[${ms[claimed]}${unit} 보너스 수령] ${Object.entries(d.bonus[claimed]).map(([k, v]) => `${STAT_LABEL[k as AbsorbStat]} +${v}${k === 'hp' ? '' : '%'}`).join(' · ')}`
            : `다음 ${next}${unit}까지 ${Math.max(0, next - kills)}`}
          <Dot on={can} />
        </button>
        <button className="btn btn-ghost btn-xs" disabled={!haunt} onClick={() => haunt && onHaunt(haunt)}>
          {haunt ? `[출몰 구역 바로가기] 구획 ${haunt}` : '출몰 구역 미도달'}
        </button>
      </div>
      <div className="tc-haunt">출몰: {d.haunt}</div>
    </div>
  );
}
