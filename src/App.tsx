import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION, type PhaseId } from './data/game_constants';
import { DeckBar } from './components/DeckBar';
import { MDebugDrawer } from './components/MDebugDrawer';
import { MToast } from './components/MToast';
import { PortraitCutin } from './components/PortraitCutin';
import { MOnboarding } from './components/MOnboarding';
import { BestiaryScreen } from './screens/BestiaryScreen';
import { CellHubScreen } from './screens/CellHubScreen';
import { CompostNurseryScreen } from './screens/CompostNurseryScreen';
import { ExploreScreen } from './screens/ExploreScreen';
import { GarageScreen } from './screens/GarageScreen';
import { HomeScreen } from './screens/HomeScreen';
import { MergeBoardScreen } from './screens/MergeBoardScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { TendingGameScreen, type RunExit } from './screens/TendingGameScreen';
import type { NavSub, NavTab, NavTarget } from './engine/growthNav';
import { GoalTracker } from './components/GoalTracker';
import { Dot, NavProvider, SubTabs, focusCard, useRedDots, type Nav } from './nav';
import { useGameStore } from './store/useGameStore';

/** v4.2 5탭 Bottom Nav (FROZEN): 홈 / 월드 / 성장 / 경제 / 내정보 */
const TABS: { id: NavTab; label: string; icon: string }[] = [
  { id: 'home', label: '홈', icon: '🏕' },
  { id: 'world', label: '월드', icon: '🗺' },
  { id: 'growth', label: '성장', icon: '🌿' },
  { id: 'economy', label: '경제', icon: '🌳' },
  { id: 'me', label: '내정보', icon: '👤' },
];
const WORLD_SUBS: { id: 'map' | 'bestiary'; label: string }[] = [{ id: 'map', label: '탐험 맵' }, { id: 'bestiary', label: '생태 도감' }];
const GROWTH_SUBS: { id: 'garage' | 'merge' | 'compost'; label: string }[] = [
  { id: 'garage', label: '🚗 차고' }, { id: 'merge', label: '🧬 머지 보드' }, { id: 'compost', label: '🍂 부숙·Nursery' },
];

interface RunState { phase: PhaseId; key: number; autoStart: boolean }

export default function App() {
  const [tab, setTab] = useState<NavTab>('home');
  const [worldSub, setWorldSub] = useState<'map' | 'bestiary'>('map');
  const [growthSub, setGrowthSub] = useState<'garage' | 'merge' | 'compost'>('garage');
  const [run, setRun] = useState<RunState | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const runSeq = useRef(1);
  const mainRef = useRef<HTMLElement>(null);
  const tick = useGameStore((s) => s.tick);
  const speed = useGameStore((s) => s.speed);
  const gold = useGameStore((s) => s.gold);
  const cg = useGameStore((s) => s.cg);
  const catalyst = useGameStore((s) => s.catalyst);
  const onboarded = useGameStore((s) => s.onboarded);
  const dots = useRedDots();

  // 시간 배속 틱 엔진
  useEffect(() => {
    useGameStore.getState().catchUpOffline();
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      tick(now - last);
      last = now;
    }, 250);
    return () => window.clearInterval(id);
  }, [tick]);

  // 버전 뱃지 3회 연속 탭 → 디버그 드로어
  const taps = useRef<number[]>([]);
  const onBadgeTap = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 700), now];
    if (taps.current.length >= 3) {
      taps.current = [];
      setDebugOpen(true);
    }
  };

  const go = useCallback((t: NavTarget) => {
    setRun(null);
    setTab(t.tab);
    if (t.tab === 'world' && (t.sub === 'map' || t.sub === 'bestiary')) setWorldSub(t.sub);
    if (t.tab === 'growth' && (t.sub === 'garage' || t.sub === 'merge' || t.sub === 'compost')) setGrowthSub(t.sub as 'garage' | 'merge' | 'compost');
    if (t.sector) useGameStore.getState().selectSector(t.sector);
    mainRef.current?.scrollTo({ top: 0 });
    if (t.focus) focusCard(t.focus);
  }, []);
  const sortie = useCallback((phase: PhaseId, opts?: { sector?: number; autoStart?: boolean }) => {
    if (opts?.sector) useGameStore.getState().selectSector(opts.sector);
    setRun({ phase, key: runSeq.current++, autoStart: !!opts?.autoStart });
  }, []);
  const nav: Nav = useMemo(() => ({ go, sortie }), [go, sortie]);

  const onRunExit = useCallback((next?: RunExit) => {
    if (next?.kind === 'retry') { sortie(next.phase, { sector: next.sector, autoStart: true }); return; }
    if (next?.kind === 'nav') { go(next.target); return; }
    setRun(null);
  }, [go, sortie]);

  const showDeck = tab === 'economy' || (tab === 'growth' && growthSub !== 'garage');

  return (
    <NavProvider value={nav}>
      <div className="app-shell">
        <div className="app-frame">
          {run ? (
            <TendingGameScreen key={run.key} phase={run.phase} autoStart={run.autoStart} onExit={onRunExit} onDebug={() => setDebugOpen(true)} />
          ) : (
            <>
              <header className="app-header">
                <div className="brand">FORefore</div>
                <div className="res-chips">
                  <span className="res-chip gold">Gold <b>{gold.toLocaleString()}</b></span>
                  <span className="res-chip cg">Cg <b>{cg.toLocaleString()}</b></span>
                  <span className="res-chip cat">Catalyst <b>{catalyst}</b></span>
                </div>
                <button className="ver-badge" onClick={onBadgeTap}>
                  {APP_VERSION}{speed > 1 && <i> ×{speed}</i>}
                </button>
              </header>
              <GoalTracker />
              {tab === 'world' && <SubTabs items={WORLD_SUBS} value={worldSub} onChange={setWorldSub} dots={dots} />}
              {tab === 'growth' && <SubTabs items={GROWTH_SUBS} value={growthSub} onChange={setGrowthSub} dots={dots} />}
              {showDeck && <DeckBar />}
              <main className="app-main" ref={mainRef}>
                {tab === 'home' && <HomeScreen />}
                {tab === 'world' && worldSub === 'map' && <ExploreScreen />}
                {tab === 'world' && worldSub === 'bestiary' && <BestiaryScreen />}
                {tab === 'growth' && growthSub === 'garage' && <GarageScreen />}
                {tab === 'growth' && growthSub === 'merge' && <MergeBoardScreen />}
                {tab === 'growth' && growthSub === 'compost' && <CompostNurseryScreen />}
                {tab === 'economy' && <CellHubScreen />}
                {tab === 'me' && <ProfileScreen />}
              </main>
              <nav className="tabbar">
                {TABS.map((t) => (
                  <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go({ tab: t.id })}>
                    <span className="tab-icon">{t.icon}<Dot on={dots[t.id]} className="tab-dot" /></span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </nav>
            </>
          )}
          {!onboarded && !run && <MOnboarding />}
          <PortraitCutin />
          <MToast />
          {debugOpen && <MDebugDrawer onClose={() => setDebugOpen(false)} />}
        </div>
      </div>
    </NavProvider>
  );
}

export type { NavSub };
