import { SYNERGIES, type SynergyId } from '../data/game_constants';
import { PROSPECTOR_ROLES, ROLES, WEAPONS, rangeLabel, weaponDps } from '../data/prospector_weapons';
import { PROSPECTOR_MAP } from '../engine/deckModifiers';
import { Portrait } from './Portrait';

/** v4.4 역할군 배지 */
export function RoleBadge({ pid, small = false }: { pid: string; small?: boolean }) {
  const r = PROSPECTOR_ROLES[pid];
  if (!r) return null;
  const role = ROLES[r.role];
  return (
    <span className={`role-badge ${small ? 'sm' : ''}`} style={{ ['--rc' as string]: role.color }} title={role.desc}>
      {role.icon} {role.name}
    </span>
  );
}

const SYN_TAGS: Record<SynergyId, string[]> = { resonance: ['#합성'], ferment: ['#부숙'], rainforest: ['#생태'], scale: ['#경제', '#생산'] };
const SYN_LABEL: Record<SynergyId, string> = { resonance: '#합성', ferment: '#부숙', rainforest: '#생태', scale: '#경제' };
/** 탑승 명단의 태그 시너지 (2인 이상) */
export function squadSynergies(pids: string[]): SynergyId[] {
  const ms = pids.map((p) => PROSPECTOR_MAP[p]).filter(Boolean);
  return SYNERGIES.filter((s) => ms.filter((m) => m.tags.some((t) => SYN_TAGS[s.id].includes(t))).length >= 2).map((s) => s.id);
}
/** 교체 시 태그 시너지 변화 */
export function synergyDelta(members: string[], outPid: string | null, inPid: string) {
  const before = squadSynergies(members);
  const after = squadSynergies([...members.filter((p) => p !== outPid), inPid]);
  return {
    gained: after.filter((s) => !before.includes(s)).map((s) => `${SYN_LABEL[s]} 활성!`),
    lost: before.filter((s) => !after.includes(s)).map((s) => `${SYN_LABEL[s]} 해제`),
    after,
  };
}

export interface CompareSide { pid: string; forge: number; frags: number; note?: string }

/** 위인 비교 카드 1장 */
export function ProsCard({ side, label, accent }: { side: CompareSide; label: string; accent?: boolean }) {
  const r = PROSPECTOR_ROLES[side.pid];
  const w = WEAPONS[side.pid];
  const dps = weaponDps(side.pid, side.forge, side.frags);
  return (
    <div className={`pros-card ${accent ? 'accent' : ''}`}>
      <div className="pc-label">{label}</div>
      <Portrait id={side.pid} size={52} />
      <b className="pc-name">{PROSPECTOR_MAP[side.pid]?.name_ko}</b>
      <RoleBadge pid={side.pid} small />
      <dl className="pc-stats">
        <dt>무기</dt><dd>{w?.name} <small>{r?.form}</small></dd>
        <dt>DPS</dt><dd><b>{Math.round(dps)}</b></dd>
        <dt>사거리</dt><dd>{r ? `${rangeLabel(r.range)} ${r.range}` : '—'}</dd>
        <dt>특수</dt><dd className="pc-sp">{r?.special}</dd>
      </dl>
      {side.note && <div className="pc-note">{side.note}</div>}
    </div>
  );
}

/** 왼쪽(현재) vs 오른쪽(새 위인) 나란히 비교 + 증감 요약 */
export function ProspectorCompare({ cur, next, members }: { cur: CompareSide; next: CompareSide; members: string[] }) {
  const dc = weaponDps(cur.pid, cur.forge, cur.frags);
  const dn = weaponDps(next.pid, next.forge, next.frags);
  const dd = dn - dc;
  const rc = PROSPECTOR_ROLES[cur.pid], rn = PROSPECTOR_ROLES[next.pid];
  const syn = synergyDelta(members, cur.pid, next.pid);
  const rangeD = (rn?.range ?? 0) - (rc?.range ?? 0);
  return (
    <div className="pros-compare">
      <div className="pc-row">
        <ProsCard side={cur} label="현재 탑승" />
        <span className="pc-vs">⇄</span>
        <ProsCard side={next} label="새로 발견" accent />
      </div>
      <div className="pc-delta">
        <span className={dd >= 0 ? 'up' : 'down'}>DPS {dd >= 0 ? '▲' : '▼'} {Math.abs(Math.round(dd))} ({Math.round(dc)} → {Math.round(dn)})</span>
        <span className={rangeD >= 0 ? 'up' : 'down'}>사거리 {rangeD === 0 ? '동일' : `${rangeD > 0 ? '▲' : '▼'} ${Math.abs(rangeD)}`}</span>
        {rc && rn && rc.role !== rn.role && <span className="role-chg">역할 {ROLES[rc.role].name} → {ROLES[rn.role].name}</span>}
        {syn.gained.map((g) => <span key={g} className="syn-on">{g}</span>)}
        {syn.lost.map((g) => <span key={g} className="syn-off">{g}</span>)}
        {syn.gained.length === 0 && syn.lost.length === 0 && <span className="muted-sm">태그 시너지 변화 없음</span>}
      </div>
    </div>
  );
}
