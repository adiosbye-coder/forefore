import { useGoal, useNav } from '../nav';

/** v4.3 헤더 아래 고정 「다음 목표」 한 줄 트래커 — 탭하면 정확한 탭·서브탭·대상 카드로 이동 + 2초 하이라이트 */
export function GoalTracker() {
  const goal = useGoal();
  const nav = useNav();
  return (
    <button className={`goal-tracker k-${goal.kind}`} onClick={() => nav.go(goal.target)}>
      <span className="gt-ic">🎯</span>
      <span className="gt-body">
        <b className="gt-tag">{goal.tag}:</b> <span className="gt-text">{goal.text}</span>
        {goal.pct !== undefined && <i className="gt-bar"><i style={{ width: `${Math.round(goal.pct * 100)}%` }} /></i>}
      </span>
      <span className="gt-cta">→ [{goal.cta}]</span>
    </button>
  );
}
