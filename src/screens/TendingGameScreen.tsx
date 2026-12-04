import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PHASES, SURVIVOR, type PhaseId } from '../data/game_constants';
import { FRAGMENTS, WEAPONS, forgeMults } from '../data/prospector_weapons';
import { CLASSES, OVERTIME, POWER_COLOR, POWER_LABEL, isBossSector } from '../data/sectors_config';
import { VEHICLE_MAP, seatCount, vehicleMults } from '../data/vehicles_mvp';
import { PROSPECTOR_MAP } from '../engine/deckModifiers';
import { getWorld } from '../engine/terrainGenerator';
import { sectorBand } from '../engine/powerRating';
import { sfx } from '../game/audio';
import { SurvivorEngine, forestSupport, type AwakenCard, type CheckpointInfo, type FlyItem, type ForestReport, type HudState, type RunResult, type SwapRequest } from '../game/survivorEngine';
import { ProspectorCompare, RoleBadge } from '../components/ProspectorCompare';
import { CfrMultLine } from '../components/CellPlant';
import { Portrait } from '../components/Portrait';
import { cfrPowerMult, maxCharges, sanctuariesFor, sectorPower, sectorReachable, squadSeats, useGameStore, useMods, type RunReward } from '../store/useGameStore';
import { STAT_LABEL, THREATS, fmtStat, type AbsorbStat, type ThreatId } from '../data/threats';
import { ThreatIcon } from '../components/ThreatIcon';
import { boostTips, frontlineBand, frontlineSector, growthActions, mergeAction, prospectorAction, vehicleAction, type NavTarget } from '../engine/growthNav';

type Stage = 'ready' | 'running' | 'result';
type Result = RunReward & { run: RunResult };
/** 런 종료 후 이동: 바로 재출격 / 성장 화면 직행 */
export type RunExit = { kind: 'retry'; phase: PhaseId; sector: number } | { kind: 'nav'; target: NavTarget };

/** MVP-02 S-08 「아마존 숲 수호 런」 v4.3 — 좌석 상한·교체 모달 · 루팅 가시성 · 내 숲 기여도 결과 브리지 */
export function TendingGameScreen({ phase, onExit, onDebug, autoStart = false }: { phase: PhaseId; onExit: (next?: RunExit) => void; onDebug: () => void; autoStart?: boolean }) {
  const planted = useGameStore((s) => s.planted);
  const garage = useGameStore((s) => s.garage);
  const fragments = useGameStore((s) => s.fragments);
  const forge = useGameStore((s) => s.forge);
  const explore = useGameStore((s) => s.explore);
  const absorbed = useGameStore((s) => s.absorbed);
  const fxMinimal = useGameStore((s) => s.fxMinimal);
  const setFxMinimal = useGameStore((s) => s.setFxMinimal);
  const completeRun = useGameStore((s) => s.completeRun);
  const showCutin = useGameStore((s) => s.showCutin);
  const mods = useMods();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SurvivorEngine | null>(null);
  const [stage, setStage] = useState<Stage>('ready');
  const [hud, setHud] = useState<HudState | null>(null);
  const [cards, setCards] = useState<AwakenCard[] | null>(null);
  const [checkpoint, setCheckpoint] = useState<CheckpointInfo | null>(null);
  const [swap, setSwap] = useState<SwapRequest | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [muted, setMuted] = useState(sfx.muted);
  const taps = useRef<number[]>([]);
  // v4.4 Fly-to-HUD
  const hostRef = useRef<HTMLDivElement>(null);
  const counterEls = useRef<Record<FlyItem['kind'], HTMLElement | null>>({ gold: null, seed: null, frag: null });
  const pending = useRef<Record<FlyItem['kind'], number>>({ gold: 0, seed: 0, frag: 0 });
  const [flies, setFlies] = useState<Fly[]>([]);
  const [flash, setFlash] = useState<Record<FlyItem['kind'], number>>({ gold: 0, seed: 0, frag: 0 });
  const flySeq = useRef(1);
  const fliesRef = useRef<Fly[]>([]);
  const arrive = useCallback((f: Fly) => {
    if (!fliesRef.current.some((x) => x.id === f.id)) return;
    pending.current[f.kind] = Math.max(0, pending.current[f.kind] - f.value);
    fliesRef.current = fliesRef.current.filter((x) => x.id !== f.id);
    setFlies(fliesRef.current);
    setFlash((x) => ({ ...x, [f.kind]: x[f.kind] + 1 }));
    sfx.arrive(f.kind);
  }, []);
  const onFly = useCallback((items: FlyItem[]) => {
    const host = hostRef.current, cv = canvasRef.current;
    if (!host || !cv) return;
    const hr = host.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    const next: Fly[] = [];
    for (const it of items) {
      const el = counterEls.current[it.kind];
      if (!el) continue;
      const tr = el.getBoundingClientRect();
      pending.current[it.kind] += it.value;
      next.push({
        id: flySeq.current++, kind: it.kind, value: it.value, count: it.count,
        sx: cr.left - hr.left + it.x, sy: cr.top - hr.top + it.y,
        tx: tr.left - hr.left + tr.width * 0.72, ty: tr.top - hr.top + tr.height / 2,
      });
    }
    let all = [...fliesRef.current, ...next];
    // 동시 비행 상한 18개 — 초과분은 즉시 도착 처리
    const over = all.length - 18;
    if (over > 0) {
      for (const f of all.slice(0, over)) pending.current[f.kind] = Math.max(0, pending.current[f.kind] - f.value);
      all = all.slice(over);
    }
    fliesRef.current = all;
    setFlies(all);
  }, []);

  const forest = forestSupport(planted, mods);
  const cfg = SURVIVOR.phase[phase];
  const spec = PHASES[phase];
  const cls = explore.cls;
  const startSector = sectorReachable(explore.cleared[cls], explore.selected[cls]) ? explore.selected[cls] : 1;
  const meta = getWorld(cls).sectors[startSector - 1];
  const squad = useMemo(() => squadSeats({ garage, fragments, forge }), [garage, fragments, forge]);
  const cells = useGameStore((s) => s.cells);
  const deck = useGameStore((s) => s.deck);
  const power = useMemo(() => sectorPower({ garage, fragments, forge, absorbed, cells, deck }, cls, startSector), [garage, fragments, forge, absorbed, cells, deck, cls, startSector]);
  const band = sectorBand(power, cls, startSector, phase, isBossSector(startSector));
  const vehicle = VEHICLE_MAP[garage.selected];
  const vStage = garage.upgrade[garage.selected] ?? 0;

  useEffect(() => () => engineRef.current?.destroy(), []);
  // 홈 [최전선 출격] / [바로 재출격]: 준비 화면 없이 즉시 시작
  useEffect(() => {
    if (!autoStart) return;
    start();
    return () => { engineRef.current?.destroy(); engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = () => {
    if (!canvasRef.current) return;
    sfx.ensure();
    const st = useGameStore.getState();
    pending.current = { gold: 0, seed: 0, frag: 0 };
    fliesRef.current = []; setFlies([]);
    const cm = cfrPowerMult(st, cls, startSector, mods);
    const eng = new SurvivorEngine(canvasRef.current, {
      phase, cls, startSector,
      cleared: st.explore.cleared[cls], openedChests: st.explore.opened[cls],
      squad, fragments: st.fragments, forge: st.forge,
      vehicleId: st.garage.selected, vehicleStage: vStage,
      mods, planted: st.planted, amazon: st.amazon, absorbed: st.absorbed, fxMinimal: st.fxMinimal, bossTest: st.bossTestNext,
      seatCap: seatCount(st.garage.selected, st.garage.license5),
      cfrMult: { global: cm.global, local: cm.local, final: cm.final },
      sanctuaries: sanctuariesFor(st.cells, cls),
    }, {
      onSwap: (req) => setSwap(req),
      onFly,
      onHud: setHud,
      onAwaken: (c) => setCards(c),
      onCutin: (pid, caption) => showCutin(pid, caption),
      onCheckpoint: (info) => setCheckpoint(info),
      onEnd: (r) => {
        const rw = completeRun(phase, r);
        setResult({ ...rw, run: r });
        setStage('result');
      },
    });
    if (st.bossTestNext) st.setBossTestNext(false);
    engineRef.current = eng;
    eng.start();
    setStage('running');
  };

  const pick = (c: AwakenCard) => { setCards(null); engineRef.current?.chooseCard(c); };
  const decideSwap = (out: string | null) => { setSwap(null); engineRef.current?.resolveSwap(out); };
  const toggleMute = () => { sfx.setMuted(!muted); setMuted(!muted); };
  const toggleFx = () => { setFxMinimal(!fxMinimal); engineRef.current?.setFxMinimal(!fxMinimal); };
  const onTimeTap = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 700), now];
    if (taps.current.length >= 3) { taps.current = []; onDebug(); }
  };
  const [pauseMenu, setPauseMenu] = useState(false);
  const timeLeft = hud ? Math.max(0, hud.nextCheckpoint - hud.time) : OVERTIME.base;

  const forestBadge = (
    <div className="forest-badge">
      <b>내 숲 지원</b>
      <span className={forest.p1 ? 'on' : ''}>P1 이속+{forest.speedPct}% · 자석+{forest.magnetPct}%</span>
      <span className={forest.pads ? 'on' : ''}>P2 포자 {forest.pads}곳</span>
      <span className={forest.turrets ? 'on' : ''}>P3 터렛 {forest.turrets}기</span>
      <span className={forest.trees > 0 ? 'gold' : ''}>P4 수호목 {forest.trees > 0 ? '12초 충격파' : '—'}</span>
      {forest.boost > 1 && <span className="gold">열대우림 +25%</span>}
    </div>
  );

  return (
    <div className="run-screen" ref={hostRef}>
      <div className="run-canvas-host">
        <canvas ref={canvasRef} className="run-canvas" />
      </div>

      {/* v4.5 미니멀 HUD — 최상단 3px 진행선 + 2행 (아이콘 + 숫자 + 바) · 상단 15% 이내 */}
      {stage !== 'ready' && hud && (
        <div className="run-hud v45">
          <div className="hud-line" title={`양분 충전 · 생태 각성 ${hud.awaken}단`}>
            <span style={{ width: `${Math.min(100, (hud.bio / hud.bioNeed) * 100)}%` }} />
            <b>{hud.awaken}단</b>
          </div>
          <div className="hud-r1">
            <span className={`hud-atk ${hud.overheat > 0 ? 'heat' : ''}`} style={{ borderColor: POWER_COLOR[hud.band] }} title={`탄소 정화력 ×${hud.cfrMult.toFixed(2)} · 구획 ${hud.sector.idx} ${POWER_LABEL[hud.band]}`}>
              {hud.overheat > 0 ? '🔥' : '⚔'} ×{hud.cfrMult >= 10 ? hud.cfrMult.toFixed(1) : hud.cfrMult.toFixed(2).replace(/0$/, '')}
            </span>
            <span className="hud-sec" title={`구획 ${hud.sector.idx}`}>
              {hud.sector.boss && !hud.sector.cleared ? '👑' : hud.sector.cleared ? '✓' : `${hud.sector.kills}/${hud.sector.need}`}
            </span>
            <div className={`hud-time ${hud.overtime > 0 ? 'ot' : ''} ${hud.timerPaused ? 'paused' : ''}`} onClick={onTimeTap}>
              <b>{hud.timerPaused && '⏸ '}{fmtClock(timeLeft)}</b>
              {hud.overtime > 0 && <span className="ot-mini">OT{hud.overtime} ×{hud.rewardMult.toFixed(1)}</span>}
              {hud.timerPaused && <span className="fire-mini">{'●'.repeat(hud.peaceFires)}<i>{'○'.repeat(Math.max(0, 5 - hud.peaceFires))}</i></span>}
            </div>
            <button className="hud-pause" onClick={() => { engineRef.current?.setUserPaused(true); setPauseMenu(true); }} aria-label="일시정지">⏸</button>
          </div>
          <div className="hud-r2">
            <div className="hud-squad">
              {hud.weapons.filter((w) => w.slot >= 0 || w.pid === 'vehicle').sort((x, y) => (x.pid === 'vehicle' ? -1 : y.pid === 'vehicle' ? 1 : x.slot - y.slot)).map((w) => (
                <span key={w.pid} className={`hs-m ${w.transcended ? 'trans' : ''} ${w.joined ? 'joined' : ''}`} title={w.name}>
                  {w.pid === 'vehicle' ? <span className="hud-vicon">{vehicle?.icon}</span> : <Portrait id={w.pid} size={20} />}
                  {w.stage > 0 && <b>{w.stage}</b>}
                </span>
              ))}
              {Array.from({ length: Math.max(0, hud.seatCap - hud.squadCount) }).map((_, i) => <span key={`e${i}`} className="hs-m empty" />)}
            </div>
            <div className="hud-cur">
              <PopNum className="gold" label="🪙" v={Math.max(0, hud.gold - Math.round(pending.current.gold))} flash={flash.gold} elRef={(el) => { counterEls.current.gold = el; }} />
              <PopNum className="seed" label="🌱" v={Math.max(0, hud.seeds - Math.round(pending.current.seed))} flash={flash.seed} elRef={(el) => { counterEls.current.seed = el; }} />
              <PopNum className="frag" label="🧩" v={Math.max(0, hud.frags - Math.round(pending.current.frag))} flash={flash.frag} elRef={(el) => { counterEls.current.frag = el; }} />
            </div>
          </div>
          {hud.boss && (
            <div className="hud-boss">
              <ThreatIcon id={hud.boss.kind} size={14} />
              <div className="hud-bar boss"><span style={{ width: `${(hud.boss.hp / hud.boss.maxHp) * 100}%`, background: POWER_COLOR[hud.boss.band] }} /></div>
            </div>
          )}
        </div>
      )}

      {/* v4.5 일시정지 메뉴 (소리 · 이펙트 · 포기는 여기로 이동) */}
      {pauseMenu && (
        <div className="run-overlay dim">
          <div className="pause-menu">
            <div className="cp-title">일시정지</div>
            {hud && (
              <div className="pm-info">
                구획 {hud.sector.idx} · <span style={{ color: POWER_COLOR[hud.band] }}>{POWER_LABEL[hud.band]}</span> · 내구도 {Math.ceil(hud.hp)}/{Math.round(hud.maxHp)} · 처치 {hud.kills}
                {hud.gate && <> · 관문 {Math.ceil(hud.gate.hpPct * 100)}%</>}
              </div>
            )}
            <button className="btn btn-primary btn-block" onClick={() => { setPauseMenu(false); engineRef.current?.setUserPaused(false); }}>계속</button>
            <div className="btn-row center">
              <button className="btn btn-ghost btn-sm" onClick={toggleMute}>{muted ? '🔇 음소거' : '🔊 소리 켬'}</button>
              <button className={`btn btn-ghost btn-sm ${fxMinimal ? 'on' : ''}`} onClick={toggleFx}>이펙트 최소화 {fxMinimal ? 'ON' : 'OFF'}</button>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm('런을 포기할까요? (보상 없음, 횟수 미소모)')) onExit(); }}>런 포기</button>
          </div>
        </div>
      )}

      {/* v4.4 Fly-to-HUD */}
      <div className="fly-layer" aria-hidden>
        {flies.map((f) => <FlyIcon key={f.id} f={f} onDone={arrive} />)}
      </div>

      {/* 덩굴 훅 */}
      {stage === 'running' && hud && !cards && !checkpoint && !swap && !pauseMenu && (
        <button
          className={`hook-btn ${hud.hookCd > 0 ? 'cd' : ''}`}
          style={{ ['--cd' as string]: `${Math.round(hud.hookCd * 360)}deg` }}
          onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.hook(); }}
        >
          <span>훅</span>
          {hud.hookCd > 0 && <small>{(hud.hookCd * 4).toFixed(1)}</small>}
        </button>
      )}

      {/* 시작 전 */}
      {stage === 'ready' && (
        <div className="run-overlay">
          <div className="run-ready">
            <div className="modal-kicker">S-08 · 아마존 숲 수호 런 · {phase} {spec.label}</div>
            <div className="run-title">{CLASSES[cls].name} · 구획 {startSector}</div>
            <div className="run-sub">
              {CLASSES[cls].area} · {meta.features.join(' · ')}
            </div>
            <div className="run-band" style={{ borderColor: POWER_COLOR[band], color: POWER_COLOR[band] }}>
              상성 {POWER_LABEL[band]} {isBossSector(startSector) && '· 관문 보스 구획'}
            </div>
            <div className="run-vehicle">
              <span className="rv-icon">{vehicle?.icon}</span>
              <div>
                <div className="run-w-name">{vehicle?.name} <small>{seatCount(garage.selected, garage.license5)}인승{garage.license5 ? ' (보조석 포함)' : ''}</small></div>
                <div className="run-w-desc">{vehicle?.attackName} {vStage > 0 && `· ${vStage}단 위력 ×${vehicleMults(vStage).dmg.toFixed(2)}`} · {vehicle?.desc}</div>
              </div>
            </div>
            <div className="run-weapons">
              {squad.length === 0 && <div className="hint">탑승 위인 없음 — 필드 합류 스팟·조각 상자를 찾으면 미완성 위인이 즉석 합류합니다</div>}
              {squad.map((m, i) => {
                const w = WEAPONS[m.pid];
                const fm = forgeMults(m.forge);
                return (
                  <div key={m.pid} className={`run-w ${i >= 1 ? 'dim' : ''}`}>
                    <Portrait id={m.pid} size={34} />
                    <div>
                      <div className="run-w-name">{i === 0 ? '★ 리더 ' : ''}{w?.name} <small>{PROSPECTOR_MAP[m.pid]?.name_ko}</small> <RoleBadge pid={m.pid} small /></div>
                      <div className="run-w-desc">{w?.desc}</div>
                      {m.forge > 0 && <div className="run-w-forge">단련 {m.forge}단 · 위력 ×{fm.dmg.toFixed(2)} · 쿨 ×{fm.cd.toFixed(2)}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
            {forestBadge}
            <CfrMultLine cls={cls} idx={startSector} compact />
            <div className="absorb-line">
              흡수 스탯 · {(['speedPct', 'hp', 'atkPct', 'magnetPct'] as AbsorbStat[]).map((k) => `${STAT_LABEL[k]} ${fmtStat(k, absorbed[k])}`).join(' · ')}
            </div>
            <div className="hint center">드래그 이동 (PC: WASD) · 우하단 [훅] / Space — 상자 낚아채기·원거리 적 끌어오기<br />60초마다 안전 복귀 / 오버타임 분기</div>
            <button className="btn btn-primary btn-block run-go" onClick={start}>출격</button>
            <div className="btn-row center">
              <button className="btn btn-ghost btn-sm" onClick={() => onExit()}>돌아가기</button>
              <button className="btn btn-ghost btn-sm" onClick={toggleMute}>{muted ? '🔇 음소거' : '🔊 소리 켬'}</button>
            </div>
          </div>
        </div>
      )}


      {/* 생태 각성 3택 */}
      {cards && (
        <div className="run-overlay dim">
          <div className="awaken">
            <div className="awaken-title">생태 각성 {hud?.awaken ?? ''}단</div>
            <div className="awaken-sub">하나를 선택하세요</div>
            <div className="awaken-cards">
              {cards.map((c) => (
                <button key={c.key} className={`aw-card aw-${c.kind}`} onClick={() => pick(c)}>
                  {c.pid === 'vehicle' ? <div className="aw-icon">{vehicle?.icon}</div>
                    : c.pid ? <Portrait id={c.pid} size={44} />
                      : <div className="aw-icon">{c.basic === 'magnet' ? '🧲' : c.basic === 'speed' ? '🍃' : '💧'}</div>}
                  <div className="aw-body">
                    <div className="aw-name">{c.title}</div>
                    <div className="aw-desc">{c.desc}</div>
                    {c.nextStage && <div className="aw-stage">→ {c.nextStage}단</div>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* v4.4 위인 교체 비교 모달 (만석) — 왼쪽 현재 탑승 vs 오른쪽 새 위인 */}
      {swap && <SwapModal swap={swap} fragments={fragments} forge={forge} onDecide={decideSwap} />}

      {/* 60초 / 30초 분기 */}
      {checkpoint && (
        <div className="run-overlay dim">
          <div className="checkpoint">
            <div className="modal-kicker">{checkpoint.overtime === 0 ? '60초 도달' : `오버타임 ${checkpoint.overtime}회차 종료`}</div>
            <div className="cp-title">어떻게 할까요?</div>
            <div className="receipt">
              <div className="receipt-row"><span>기본 획득분</span><b>P1 재료 {Math.floor(checkpoint.base.seeds)} · Gold {Math.round(checkpoint.base.gold)} · 조각 {sumFrags(checkpoint.base.frags)}</b></div>
              {checkpoint.overtime > 0 && <div className="receipt-row"><span>오버타임 추가분 (배율 적용)</span><b>P1 재료 {Math.floor(checkpoint.ot.seeds)} · Gold {Math.round(checkpoint.ot.gold)} · 조각 {sumFrags(checkpoint.ot.frags)}</b></div>}
            </div>
            <button className="btn btn-primary btn-block" onClick={() => { setCheckpoint(null); engineRef.current?.safeReturn(); }}>
              안전 복귀 — 획득분 100% 확정 수령
            </button>
            <button className="btn btn-danger btn-block cp-go" onClick={() => { setCheckpoint(null); engineRef.current?.continueOvertime(); }}>
              계속 진행 · 오버타임 +{OVERTIME.segment}초 <b>(보상 ×{checkpoint.nextMult.toFixed(1)})</b>
            </button>
            <div className="hint center">오버타임마다 적 스펙 급증 · 사망 시 기본 60초 보상은 100% 보장, 오버타임 추가분은 {Math.round(OVERTIME.deathKeepOvertime * 100)}%만 수령</div>
          </div>
        </div>
      )}

      {/* 결과 = 즉시 성장 브리지 */}
      {stage === 'result' && result && <ResultBridge phase={phase} result={result} fragments={fragments} onExit={onExit} />}
    </div>
  );
}

/** v4.2 런 결과 모달 — ① 획득 자원 ② 진행 진단 ③ [강화하러 가기] / [바로 재출격] */
function ResultBridge({ phase, result, fragments, onExit }: { phase: PhaseId; result: Result; fragments: Record<string, number>; onExit: (next?: RunExit) => void }) {
  const st = useGameStore();
  const mods = useMods();
  const r = result.run;
  const cls = st.explore.cls;
  const front = frontlineSector(st);
  const band = frontlineBand(st, front);
  const actions = growthActions(st).filter((a) => a.icon !== '🗺️');
  const tips = boostTips(st);
  const gateFail = !!result.gateLeft;
  const progressed = r.cleared.length > 0 || result.gatesBroken > 0 || r.gateBossKills.length > 0;
  const showTips = gateFail || (!result.victory && !progressed) || band === 'red';
  const ts = st.tending[phase];
  const canRetry = ts.recoverUntil === null && ts.used < maxCharges(phase, mods);
  const upgrade = actions[0] ?? (tips[0] ? { target: tips[0].target, area: '추천', text: tips[0].label } : null);
  const killList = (Object.entries(result.killsBy) as [ThreatId, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const absorbLine = (['speedPct', 'hp', 'atkPct', 'magnetPct'] as AbsorbStat[]).filter((k) => result.absorbed[k] > 0).map((k) => `${STAT_LABEL[k]} ${fmtStat(k, result.absorbed[k])}`);

  return (
    <div className="run-overlay dim">
      <div className={`tg-reward-card bridge ${result.victory ? 'win' : 'lose'}`}>
        <div className="modal-kicker">
          {phase} · {result.victory ? `안전 복귀${r.overtime > 0 ? ` (오버타임 ${r.overtime}회)` : ''}` : r.overtime > 0 ? '오버타임 중 쓰러짐' : '숲이 쓰러졌습니다'}
        </div>
        <div className="tg-acc">{result.victory ? '수호 성공!' : `${Math.floor(r.time)}초 생존`}</div>
        {!result.victory && (
          <div className="hint center">
            {r.overtime > 0 ? `기본분 100% · 오버타임 추가분 ${Math.round(result.keepOt * 100)}% 수령` : `조기 종료 — 획득분 ${Math.round(result.keep * 100)}% 수령`}
          </div>
        )}

        {/* ① 획득 자원 */}
        <div className="bridge-sec">
          <div className="bridge-h">① 획득 자원</div>
          {(() => {
            const va = vehicleAction(st), ma = mergeAction(st), pa = prospectorAction(st);
            const p1 = result.drops[1] + result.drops[2] + result.drops[3];
            const fragN = Object.values(result.frags).reduce((x, y) => x + y, 0);
            const go = (t: NavTarget) => onExit({ kind: 'nav', target: t });
            return (
              <div className="spend-rows">
                <div className="spend-row gold">
                  <span className="sr-ic">🪙</span><span className="sr-name">Gold</span><b>+{result.gold.toLocaleString()}</b>
                  <button className="sr-btn" onClick={() => go(va?.target ?? { tab: 'growth', sub: 'garage', focus: `vehicle:${st.garage.selected}` })}>→ [차고 강화]{va && <i className="o-dot" />}</button>
                </div>
                <div className="spend-row p1">
                  <span className="sr-ic">🌱</span><span className="sr-name">P1 재료 <small>T1 {result.drops[1]} · T2 {result.drops[2]} · T3 {result.drops[3]}</small></span><b>+{p1}</b>
                  <button className="sr-btn" onClick={() => go(ma?.target ?? { tab: 'growth', sub: 'merge' })}>→ [바로 머지]{ma && <i className="o-dot" />}</button>
                </div>
                <div className="spend-row frag">
                  <span className="sr-ic">🧩</span><span className="sr-name">위인 조각</span><b>+{fragN}</b>
                  <button className="sr-btn" onClick={() => go(pa?.target ?? { tab: 'growth', sub: 'garage', focus: 'squad' })}>→ [차고 확인]{pa && <i className="o-dot" />}</button>
                </div>
                <div className="spend-row cg"><span className="sr-ic">🌳</span><span className="sr-name">Cg</span><b>+{result.cg.toLocaleString()}</b><span className="sr-none" /></div>
              </div>
            );
          })()}
          {Object.keys(result.frags).length > 0 && (
            <div className="frag-gains">
              {Object.entries(result.frags).map(([pid, n]) => (
                <span key={pid} className={`frag-gain ${result.completed.includes(pid) ? 'done' : ''}`}>
                  <Portrait id={pid} size={22} /> 🧩+{n} <small>({Math.min(fragments[pid] ?? 0, 999)}{(fragments[pid] ?? 0) < FRAGMENTS.complete ? `/${FRAGMENTS.complete}` : ''})</small>
                </span>
              ))}
            </div>
          )}
          {absorbLine.length > 0 && <div className="bridge-absorb">이번 판 영구 흡수 · {absorbLine.join(' · ')}</div>}
          {killList.length > 0 && (
            <div className="kill-chips">
              {killList.map(([id, n]) => <span key={id} className="kill-chip"><ThreatIcon id={id} size={18} />{THREATS[id].name} {n}</span>)}
            </div>
          )}
        </div>

        {result.forest && <ForestShare f={result.forest} />}

        {/* ② 진행 진단 */}
        <div className={`bridge-sec diag ${gateFail ? 'fail' : progressed ? 'ok' : ''}`}>
          <div className="bridge-h">② 진행 진단</div>
          {progressed && (
            <div className="diag-ok">
              {result.gatesBroken > 0 && <>관문 {result.gatesBroken}개 돌파 · </>}
              {r.cleared.length > 0 && <>구획 {r.cleared.join(', ')} 정화 · </>}
              {r.gateBossKills.length > 0 && <>관문 보스 격파 · </>}
              다음 목표 <b>구획 {cls}-{front}</b> <span className="band-pill" style={{ color: POWER_COLOR[band], borderColor: POWER_COLOR[band] }}>{POWER_LABEL[band]}</span>
            </div>
          )}
          {gateFail && result.gateLeft && (
            <div className="diag-gate">
              <b>관문 남은 내구도 {result.gateLeft.hpPct}%</b> <small>(구획 {result.gateLeft.a} ↔ {result.gateLeft.b} · 3초 무타격 시 장벽 복구)</small>
              <div className="gate-meter"><span style={{ width: `${result.gateLeft.hpPct}%` }} /></div>
            </div>
          )}
          {!progressed && !gateFail && <div className="hint">이번 판 구획·관문 진척 없음 — 화력을 보강하면 돌파가 쉬워집니다</div>}
          {showTips && tips.length > 0 && (
            <div className="tips">
              <small>추천 보강</small>
              {tips.map((t) => (
                <button key={t.label} className="tip-btn" onClick={() => onExit({ kind: 'nav', target: t.target })}>
                  <b>{t.label}</b><small>{t.why}</small><span>›</span>
                </button>
              ))}
            </div>
          )}
          {result.classUnlocked && <div className="unlock-banner">체급 {result.classUnlocked} 해금!</div>}
        </div>

        {/* ③ 원탭 액션 */}
        <div className="bridge-actions">
          <button className={`btn btn-block bridge-up ${upgrade ? 'has' : ''}`} onClick={() => onExit(upgrade ? { kind: 'nav', target: upgrade.target } : { kind: 'nav', target: { tab: 'growth', sub: 'garage' } })}>
            <span>강화하러 가기</span>
            <small>{upgrade ? `${upgrade.area}: ${upgrade.text}` : '차고에서 강화'}</small>
            {upgrade && <i className="red-dot" />}
          </button>
          <button className="btn btn-primary btn-block bridge-retry" disabled={!canRetry} onClick={() => onExit({ kind: 'retry', phase, sector: front })}>
            <span>▶ 바로 재출격</span>
            <small>{canRetry ? `구획 ${cls}-${front} · ${phase}` : `${phase} 회복 중`}</small>
          </button>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => onExit({ kind: 'nav', target: { tab: 'home' } })}>홈으로</button>
      </div>
    </div>
  );
}

/** v4.4 HUD 획득 카운터: Fly-to-HUD 아이콘 도착 시 발광(Flash) + 부드러운 카운트업 */
function PopNum({ v, label, className, flash, elRef }: { v: number; label: string; className: string; flash: number; elRef: (el: HTMLSpanElement | null) => void }) {
  const [shown, setShown] = useState(v);
  const cur = useRef(v);
  const el = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const from = cur.current, to = v;
    if (from === to) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 360);
      const val = from + (to - from) * (1 - Math.pow(1 - k, 3));
      cur.current = val;
      setShown(val);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  useEffect(() => {
    if (!flash || !el.current) return;
    el.current.animate(
      [{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: 'scale(1.28)', filter: 'brightness(1.9)', offset: 0.35 }, { transform: 'scale(1)', filter: 'brightness(1)' }],
      { duration: 320, easing: 'ease-out' },
    );
  }, [flash]);
  return (
    <span ref={(e) => { el.current = e; elRef(e); }} className={`hud-counter ${className}`}>
      {label} <b>{Math.round(shown).toLocaleString()}</b>
    </span>
  );
}

interface Fly { id: number; kind: FlyItem['kind']; value: number; count: number; sx: number; sy: number; tx: number; ty: number }
/** 캐릭터 위치 → HUD 카운터까지 포물선 비행 */
function FlyIcon({ f, onDone }: { f: Fly; onDone: (f: Fly) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const H = 70 + Math.random() * 60;
    const side = (Math.random() - 0.5) * 60;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = f.sx + (f.tx - f.sx) * t + side * Math.sin(Math.PI * t);
      const y = f.sy + (f.ty - f.sy) * t - H * 4 * t * (1 - t);
      frames.push({ transform: `translate(${x}px, ${y}px) scale(${1.15 - 0.45 * t}) rotate(${t * 360}deg)`, opacity: t > 0.92 ? 0.6 : 1 });
    }
    const anim = el.animate(frames, { duration: 560 + Math.random() * 160, easing: 'cubic-bezier(.45,.05,.75,.95)', fill: 'forwards' });
    anim.onfinish = () => onDone(f);
    return () => anim.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className={`fly fly-${f.kind}`}>
      <i />
      {f.count > 1 && <b>+{f.kind === 'gold' ? Math.round(f.value * f.count) : f.count}</b>}
    </div>
  );
}

/** v4.4 위인 교체 비교 모달 */
function SwapModal({ swap, fragments, forge, onDecide }: { swap: SwapRequest; fragments: Record<string, number>; forge: Record<string, number>; onDecide: (out: string | null) => void }) {
  // 기본 선택: 예상 DPS 가 가장 낮은 탑승 위인
  const [sel, setSel] = useState(() => swap.members.slice().sort((a, b) => (WEAPONS[a.pid]?.baseDmg ?? 0) / (WEAPONS[a.pid]?.baseCd ?? 1) - (WEAPONS[b.pid]?.baseDmg ?? 0) / (WEAPONS[b.pid]?.baseCd ?? 1))[0]?.pid ?? swap.members[0]?.pid);
  const m = swap.members.find((x) => x.pid === sel) ?? swap.members[0];
  const ids = swap.members.map((x) => x.pid);
  return (
    <div className="run-overlay dim">
      <div className="swap-modal v44">
        <div className="modal-kicker">{swap.caption} · 좌석 {swap.cap}/{swap.cap}석 만석 · {swap.name} 조각 <b>+1</b> 확정 (보유 {swap.frags})</div>
        {m && (
          <ProspectorCompare
            cur={{ pid: m.pid, forge: forge[m.pid] ?? 0, frags: fragments[m.pid] ?? FRAGMENTS.complete, note: `${m.leader ? '★ 리더 · ' : ''}${m.stage > 0 ? `각성 ${m.stage}단 (교체 시 소실)` : '각성 없음'}` }}
            next={{ pid: swap.pid, forge: forge[swap.pid] ?? 0, frags: swap.frags, note: swap.frags < FRAGMENTS.complete ? `미완성 ${swap.frags}/${FRAGMENTS.complete}조각 · 위력 보정 적용` : '소집 완료' }}
            members={ids}
          />
        )}
        {swap.members.length > 1 && (
          <div className="swap-pick">
            <small>내릴 위인 선택</small>
            {swap.members.map((x) => (
              <button key={x.pid} className={`sp-btn ${x.pid === sel ? 'on' : ''}`} onClick={() => setSel(x.pid)}>
                <Portrait id={x.pid} size={30} /><span>{x.leader ? '★' : ''}{x.name}</span><RoleBadge pid={x.pid} small />
              </button>
            ))}
          </div>
        )}
        <button className="btn btn-accent btn-block" onClick={() => onDecide(m?.pid ?? null)}>[교체 탑승] {m?.name} 하차 → {swap.name} 탑승</button>
        <button className="btn btn-primary btn-block" onClick={() => onDecide(null)}>[현재 스쿼드 유지 · 조각만 수령 (+1)]</button>
        <div className="hint center">교체해도 조각은 중복 지급되지 않습니다 · 내린 위인의 각성 단계는 이번 런에서 사라집니다</div>
      </div>
    </div>
  );
}

/** v4.3 좌상단 「탑승 N / M석」 미니 슬롯 바 */
/** v4.5 m:ss 타이머 */
function fmtClock(sec: number) {
  const v = Math.ceil(sec);
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
}

/** v4.3 결과 모달 「내 숲 기여도」 — 탈것·스쿼드 vs 내 숲 피해 비교 */
function ForestShare({ f }: { f: ForestReport }) {
  const total = Math.max(1, f.squadDmg + f.forestDmg);
  const fp = Math.round((f.forestDmg / total) * 100);
  const sp = 100 - fp;
  const plantedAny = f.planted.P1 + f.planted.P2 + f.planted.P3 + f.planted.P4 > 0;
  return (
    <div className="bridge-sec forest-share">
      <div className="bridge-h">🌳 내 숲 기여도</div>
      <div className="fs-bar"><span className="sq" style={{ width: `${sp}%` }} /><span className="fo" style={{ width: `${fp}%` }} /></div>
      <div className="fs-legend"><span>🚗 탈것·스쿼드 <b>{sp}%</b></span><span>🌳 내 숲 <b>{fp}%</b></span></div>
      <div className="fs-stats">
        <span className={f.planted.P1 ? 'on' : ''}>P1 이끼 카펫 {f.mossPatches}곳</span>
        <span className={f.planted.P2 ? 'on' : ''}>P2 둔화 {f.slowed}체 · +{f.padDmg.toLocaleString()}</span>
        <span className={f.planted.P3 ? 'on' : ''}>P3 터렛 피해 {f.turretDmg.toLocaleString()}</span>
        <span className={f.planted.P4 ? 'on' : ''}>P4 수호목 발동 {f.shockCount}회{f.treeHeal > 0 ? ` · +${f.treeHeal} HP` : ''}</span>
        {f.wetPatches > 0 && <span className="on">💧 비·물 복원 {f.wetPatches}곳 · +{f.rainHeal} HP</span>}
      </div>
      {!plantedAny && <div className="hint">Cell에 식재하면 다음 런부터 전장에 숲이 함께 싸웁니다 (P1 이속·P2 둔화·P3 터렛·P4 수호목)</div>}
    </div>
  );
}

function sumFrags(f: Record<string, number>) {
  return Object.values(f).reduce((a, b) => a + b, 0);
}
