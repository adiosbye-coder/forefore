import { useMemo } from 'react';
import { PHASES, PHASE_ORDER, SURVIVOR, type PhaseId } from '../data/game_constants';
import { CLASSES, CLASS_IDS, MAP, POWER_COLOR, SCALE_PROMOTION_TREES, SECTOR_RULES, SHARED_SANCTUARIES, POWER_LABEL, isBossSector, sectorIdx, sectorRewardMult, sectorRow } from '../data/sectors_config';
import { MAX_TIER } from '../data/game_constants';
import { CellPlantPanel, CfrMultLine } from '../components/CellPlant';
import { getWorld } from '../engine/terrainGenerator';
import { sectorBand } from '../engine/powerRating';
import { cellKey, fmtDuration, maxCharges, rowOpen, sectorPower, sectorReachable, sweepTargets, treesInClass, useGameStore, useMods } from '../store/useGameStore';
import { STAT_LABEL, THREATS, bossKindOf, fmtStat, type AbsorbStat } from '../data/threats';
import { useNav } from '../nav';

/** v4.2 [월드 › 탐험 맵] — 체급 1~3 · 10×10 구획 · Fog of War · 관문 보스 · 자동 소탕 */
export function ExploreScreen() {
  const nav = useNav();
  const onStartTending = (p: PhaseId) => nav.sortie(p, { sector: selected });
  const explore = useGameStore((s) => s.explore);
  const garage = useGameStore((s) => s.garage);
  const fragments = useGameStore((s) => s.fragments);
  const forge = useGameStore((s) => s.forge);
  const absorbed = useGameStore((s) => s.absorbed);
  const cells = useGameStore((s) => s.cells);
  const deck = useGameStore((s) => s.deck);
  const inv = useGameStore((s) => s.inv);
  const prem = useGameStore((s) => s.prem);
  const plantTree = useGameStore((s) => s.plantTree);
  const setExploreClass = useGameStore((s) => s.setExploreClass);
  const selectSector = useGameStore((s) => s.selectSector);
  const autoSweep = useGameStore((s) => s.autoSweep);

  const cls = explore.cls;
  const world = getWorld(cls);
  const cleared = explore.cleared[cls];
  const opened = explore.opened[cls];
  const selected = sectorReachable(cleared, explore.selected[cls]) ? explore.selected[cls] : 1;
  // v4.4 구획별 전투력 = 스쿼드 DPS × 탄소 정화력(전체 보정 × 구획 홈그라운드)
  const powerOf = useMemo(() => {
    const memo: Record<number, number> = {};
    return (idx: number) => (memo[idx] ??= sectorPower({ garage, fragments, forge, absorbed, cells, deck }, cls, idx));
  }, [garage, fragments, forge, absorbed, cells, deck, cls]);
  const sweep = useMemo(() => sweepTargets({ garage, fragments, forge, absorbed, explore, cells, deck }, cls), [garage, fragments, forge, absorbed, explore, cells, deck, cls]);
  const meta = world.sectors[selected - 1];
  const band = sectorBand(powerOf(selected), cls, selected, 'P1', isBossSector(selected));
  const bossesDown = cleared.filter((i) => isBossSector(i)).length;
  // v4.4 체급 승급 조건: 최종 관문 보스 격파 AND 고목 식재 수
  const finalIdx = MAP.cols * MAP.rows;
  const bossOk = cleared.includes(finalIdx);
  const trees = treesInClass(cells, cls);
  const needTrees = SCALE_PROMOTION_TREES[cls];
  const promoted = explore.unlockedCls > cls;
  const shared = SHARED_SANCTUARIES[cls];
  const myTrees = (idx: number) => cells[cellKey(cls, idx)]?.tiers[MAX_TIER]?.n ?? 0;
  const t10 = inv[MAX_TIER] + prem[MAX_TIER];

  return (
    <div className="screen">
      <div className="class-tabs">
        {CLASS_IDS.map((c) => (
          <button key={c} className={`class-tab ${cls === c ? 'on' : ''}`} disabled={c > explore.unlockedCls} onClick={() => setExploreClass(c)}>
            <b>체급 {c}</b>
            <small>{c > explore.unlockedCls ? '🔒 잠김' : CLASSES[c].area}</small>
          </button>
        ))}
      </div>

      {cls < 3 && (
        <div className={`promo-bar ${promoted ? 'done' : ''}`} data-focus="promo">
          <div className="pb-head">
            <b>체급 {cls} → {cls + 1} 승급 조건:</b>
            <span className={bossOk ? 'ok' : ''}>최종 관문 보스 {bossOk ? '✓' : `✗ (구획 ${finalIdx})`}</span>
            <span>·</span>
            <span className={trees >= needTrees ? 'ok' : ''}>고목 식재 {Math.min(trees, needTrees)}/{needTrees}그루{trees >= needTrees ? ' ✓' : ''}</span>
            {promoted && <span className="pb-done">해금됨</span>}
          </div>
          <div className="pb-track">
            <span className="pb-boss" style={{ width: bossOk ? '50%' : '0%' }} />
            <span className="pb-tree" style={{ width: `${Math.min(1, trees / needTrees) * 50}%` }} />
          </div>
          {!promoted && trees < needTrees && <small>T10 고목은 <b>정화 완료 구획</b>을 탭해 심습니다 (보유 {t10}그루 · 구획당 성소 최대 5그루)</small>}
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <span className="card-title">{CLASSES[cls].name} · {CLASSES[cls].area}</span>
          <span className="muted-sm">정화 {cleared.length}/100 · 관문 보스 {bossesDown}/10</span>
        </div>
        <div className="hint">{CLASSES[cls].desc}</div>
        <div className="sector-grid">
          {Array.from({ length: MAP.rows }).map((_, r) =>
            Array.from({ length: MAP.cols }).map((__, c) => {
              const idx = sectorIdx(c, r);
              const m = world.sectors[idx - 1];
              const isCleared = cleared.includes(idx);
              const reach = sectorReachable(cleared, idx);
              const open = rowOpen(cleared, r);
              const known = isCleared || reach;
              const b = known && !isCleared ? sectorBand(powerOf(idx), cls, idx, 'P1', m.boss) : null;
              const mt = myTrees(idx);
              const sh = shared.find((x) => x.idx === idx);
              return (
                <button
                  key={idx}
                  className={`sector ${isCleared ? 'cleared' : reach ? 'reach' : open ? 'fog' : 'locked'} ${idx === selected ? 'sel' : ''}`}
                  style={b ? { borderColor: POWER_COLOR[b] } : undefined}
                  disabled={!reach}
                  onClick={() => selectSector(idx)}
                  title={known ? m.features.join(' · ') : '미탐색'}
                >
                  <span className="sec-num">{idx}</span>
                  {(mt > 0 || sh) && <span className={`sec-sanc ${mt > 0 ? 'mine' : 'shared'}`}>{mt > 0 ? `🌳${mt}` : '🕊'}</span>}
                  <span className="sec-icon">
                    {m.boss ? (isCleared ? '🏳' : '⚔') : known ? (m.deadEnd && !opened.includes(idx) ? (m.deadEnd.kind === 'fragment' ? '◆' : '★') : m.joinSpot ? '✦' : m.dump && !isCleared ? '🗑' : '') : !open ? '🔒' : '?'}
                  </span>
                </button>
              );
            }),
          )}
        </div>
        <div className="legend">
          <span><i className="lg cleared" />정화</span>
          <span><i className="lg" style={{ borderColor: POWER_COLOR.green }} />압도</span>
          <span><i className="lg" style={{ borderColor: POWER_COLOR.orange }} />적정</span>
          <span><i className="lg" style={{ borderColor: POWER_COLOR.red }} />강적·우회</span>
          <span>⚔ 관문 보스 · ◆ 조각 상자 · ★ 황금 양분 · ✦ 합류 스팟 · 🗑 무단 폐기물 · 🌳 내 고목 성소 · 🕊 공용 성소</span>
        </div>
      </div>

      <div className="card sector-panel" data-focus="sector-panel">
        <div className="card-head">
          <span className="card-title">구획 {selected} {meta.boss && <span className="core-badge">관문 보스 · {THREATS[bossKindOf(sectorRow(selected))].name}</span>}</span>
          <span className="band-pill" style={{ color: POWER_COLOR[band], borderColor: POWER_COLOR[band] }}>{cleared.includes(selected) ? '정화됨' : POWER_LABEL[band]}</span>
        </div>
        <div className="feature-chips">{meta.features.map((f) => <span key={f} className="tag">{f}</span>)}</div>
        <div className="hint">보상 배율 ×{sectorRewardMult(cls, selected).toFixed(2)} · 정화 조건: 구획 안 적 {SECTOR_RULES.purgeKills + (cls - 1) * SECTOR_RULES.purgeKillsPerClass}체 처치{meta.boss ? ' / 관문 보스 격파' : ''}</div>
        <CfrMultLine cls={cls} idx={selected} compact />
        {t10 > 0 && cleared.includes(selected) && myTrees(selected) < 5 && (
          <button className="btn btn-accent btn-block btn-sm tree-btn" onClick={() => plantTree(selected)}>🌳 [이 구획에 T10 고목 식재 · 성소] 보유 {t10} · 성소 {myTrees(selected)}/5</button>
        )}
        <div className="sortie-row">
          {PHASE_ORDER.map((p) => <SortieChip key={p} phase={p} onStart={() => onStartTending(p)} />)}
        </div>
      </div>

      <CellPlantPanel />

      <div className="card">
        <div className="card-head">
          <span className="card-title">청사진/드론 자동 소탕</span>
          <span className="muted-sm">초록(압도) 미정화 하위 구획</span>
        </div>
        <button className="btn btn-accent btn-block" disabled={sweep.length === 0} onClick={() => autoSweep()}>
          [청사진/드론 자동 소탕] {sweep.length}구획 일괄 정화
        </button>
        <div className="hint">보상: 구획당 정화 보너스의 50% (P1 씨앗 · Gold)</div>
      </div>

      <button className="card absorb-card link-card" onClick={() => nav.go({ tab: 'world', sub: 'bestiary' })}>
        <div className="card-head"><span className="card-title">📖 영구 흡수 스탯 · 생태 도감</span><span className="nc-go">›</span></div>
        <div className="absorb-grid four">
          {(['speedPct', 'hp', 'atkPct', 'magnetPct'] as AbsorbStat[]).map((k) => (
            <div key={k}><small>{STAT_LABEL[k]}</small><b>{fmtStat(k, absorbed[k])}</b></div>
          ))}
        </div>
      </button>
    </div>
  );
}

function SortieChip({ phase, onStart }: { phase: PhaseId; onStart: () => void }) {
  const st = useGameStore((s) => s.tending[phase]);
  const gameTime = useGameStore((s) => s.gameTime);
  const mods = useMods();
  const max = maxCharges(phase, mods);
  const recovering = st.recoverUntil !== null;
  return (
    <button className={`sortie t-row-${phase.toLowerCase()}`} disabled={recovering} onClick={onStart}>
      <b>{phase} 출격</b>
      <small>{PHASES[phase].label}</small>
      <small>{recovering ? `회복 ${fmtDuration((st.recoverUntil ?? 0) - gameTime)}` : `${Math.max(0, max - st.used)}/${max} · 보상 ×${SURVIVOR.phase[phase].rewardMult}`}</small>
    </button>
  );
}
