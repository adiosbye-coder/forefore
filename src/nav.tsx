import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { PhaseId } from './data/game_constants';
import { nextGoal, redDots, type NavSub, type NavTab, type NavTarget } from './engine/growthNav';
import { useGameStore } from './store/useGameStore';

/** v4.2 화면 동선 컨텍스트 — 어디서든 목적지로 직행 / 즉시 출격 */
export interface Nav {
  go: (t: NavTarget) => void;
  /** autoStart: 준비 화면 없이 즉시 60초 런 시작 */
  sortie: (phase: PhaseId, opts?: { sector?: number; autoStart?: boolean }) => void;
}
const Ctx = createContext<Nav>({ go: () => {}, sortie: () => {} });
export const NavProvider = ({ value, children }: { value: Nav; children: ReactNode }) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useNav = () => useContext(Ctx);

/** growthNav 입력 상태 (재화·인벤토리 변화에 반응) */
function useNavState() {
  const gold = useGameStore((s) => s.gold);
  const inv = useGameStore((s) => s.inv);
  const prem = useGameStore((s) => s.prem);
  const garage = useGameStore((s) => s.garage);
  const fragments = useGameStore((s) => s.fragments);
  const forge = useGameStore((s) => s.forge);
  const deck = useGameStore((s) => s.deck);
  const compost = useGameStore((s) => s.compost);
  const bestiary = useGameStore((s) => s.bestiary);
  const explore = useGameStore((s) => s.explore);
  const absorbed = useGameStore((s) => s.absorbed);
  const planted = useGameStore((s) => s.planted);
  const cells = useGameStore((s) => s.cells);
  return useMemo(
    () => ({ gold, inv, prem, garage, fragments, forge, deck, compost, bestiary, explore, absorbed, planted, cells }),
    [gold, inv, prem, garage, fragments, forge, deck, compost, bestiary, explore, absorbed, planted, cells],
  );
}
/** 레드닷 상태 */
export function useRedDots() {
  const st = useNavState();
  return useMemo(() => redDots(st), [st]);
}
/** v4.3 다음 목표 (전 화면 트래커) */
export function useGoal() {
  const st = useNavState();
  return useMemo(() => nextGoal(st), [st]);
}

/** v4.3 대상 카드 하이라이트: data-focus 키를 찾아 스크롤 + 2초 테두리 */
export function focusCard(key: string, root: ParentNode = document) {
  let tries = 0;
  const attempt = () => {
    const el = root.querySelector<HTMLElement>(`[data-focus="${CSS.escape(key)}"]`);
    if (!el) { if (tries++ < 12) window.setTimeout(attempt, 60); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('focus-hl');
    void el.offsetWidth;
    el.classList.add('focus-hl');
    window.setTimeout(() => el.classList.remove('focus-hl'), 2000);
  };
  window.setTimeout(attempt, 30);
}

export const Dot = ({ on, className = '' }: { on: boolean; className?: string }) => (on ? <i className={`red-dot ${className}`} aria-label="지금 가능" /> : null);

export function SubTabs<T extends NavSub>({ items, value, onChange, dots }: { items: { id: T; label: string }[]; value: T; onChange: (v: T) => void; dots?: Partial<Record<NavSub | NavTab, boolean>> }) {
  return (
    <div className="subtabs">
      {items.map((it) => (
        <button key={it.id} className={value === it.id ? 'on' : ''} onClick={() => onChange(it.id)}>
          {it.label}<Dot on={!!dots?.[it.id]} />
        </button>
      ))}
    </div>
  );
}
