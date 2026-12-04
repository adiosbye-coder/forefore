// v4.2 「출격 → 업그레이드 → 탐색」 코어 루프 내비게이터
// v4.3: 전 화면 「다음 목표 트래커」(nextGoal) · 대상 카드 포커스 키 · 즉시 실행 가능한 행동(exec)
// 현재 재화·인벤토리를 검사해 지금 실행 가능한 성장 행동 · 레드닷 · 실패 시 추천 보강을 계산 (순수 함수)
import { COMPOST, MAX_TIER, tierPhase } from '../data/game_constants';
import { FORGE, FRAGMENTS, forgeCost } from '../data/prospector_weapons';
import { CLASSES, MAP, isBossSector, sectorRow, type ClassId, type PowerBand } from '../data/sectors_config';
import { THREATS, THREAT_IDS, bossKindOf, claimable, type ThreatId } from '../data/threats';
import { VEHICLES, VEHICLE_MAP, VEHICLE_UPGRADE, seatCount, vehicleUpgradeCost } from '../data/vehicles_mvp';
import { PROSPECTOR_MAP, computeModifiers } from './deckModifiers';
import { sectorBand } from './powerRating';
import { getWorld, type SectorMeta } from './terrainGenerator';
import { isComplete, sectorPower, sectorReachable, treesInClass, type GameState } from '../store/useGameStore';
import { tierLabel } from '../data/species';
import { SCALE_PROMOTION_TREES } from '../data/sectors_config';

export type NavTab = 'home' | 'world' | 'growth' | 'economy' | 'me';
export type NavSub = 'map' | 'bestiary' | 'garage' | 'merge' | 'compost';
/** focus: 이동 후 2초 하이라이트할 카드 키 (data-focus 속성과 매칭) */
export interface NavTarget { tab: NavTab; sub?: NavSub; sector?: number; focus?: string }

/** 홈 「지금 바로 강해지기」에서 화면 이동 없이 바로 실행할 수 있는 행동 */
export type GrowthExec =
  | { kind: 'buy'; id: string } | { kind: 'upgrade'; id: string } | { kind: 'forge'; id: string }
  | { kind: 'seat'; id: string; seat: number } | { kind: 'claim'; id: ThreatId };

export interface GrowthAction {
  id: string;
  icon: string;
  area: string;
  text: string;
  sub?: string;
  target: NavTarget;
  exec?: GrowthExec;
}

type S = Pick<GameState, 'gold' | 'inv' | 'prem' | 'garage' | 'fragments' | 'forge' | 'deck' | 'compost' | 'bestiary' | 'explore' | 'absorbed' | 'planted' | 'cells'>;

const disc = (s: S, n: number) => Math.ceil(n * (1 - computeModifiers(s.deck).goldDiscount));

// ── 탐험 파생 ──
/** 최전선 구획: 선택 구획(도달 가능·미정화) → 아니면 도달 가능한 가장 앞 미정화 구획 */
export function frontlineSector(s: Pick<S, 'explore'>, cls: ClassId = s.explore.cls) {
  const cleared = s.explore.cleared[cls];
  const sel = s.explore.selected[cls];
  if (sectorReachable(cleared, sel) && !cleared.includes(sel)) return sel;
  for (let i = 1; i <= MAP.cols * MAP.rows; i++) if (!cleared.includes(i) && sectorReachable(cleared, i)) return i;
  return sectorReachable(cleared, sel) ? sel : 1;
}
export function frontlineBand(s: S, idx: number): PowerBand {
  return sectorBand(sectorPower(s, s.explore.cls, idx), s.explore.cls, idx, 'P1', isBossSector(idx));
}
/** 구획 핵심 보상 & 특이사항 미리보기 */
export function sectorPreview(s: Pick<S, 'explore'>, idx: number): string[] {
  const cls = s.explore.cls;
  const m = getWorld(cls).sectors[idx - 1];
  const opened = s.explore.opened[cls].includes(idx);
  const out = ['P1 재료', 'Gold'];
  if (m.boss) out.push(`⚔ ${THREATS[bossKindOf(m.row)].name} · 대량 위인 조각`);
  if (m.deadEnd && !opened) out.push(m.deadEnd.kind === 'fragment' ? '🧩 위인 조각 상자 있음' : '★ 황금 양분 상자 있음');
  if (m.joinSpot) out.push('✦ 위인 합류 스팟');
  if (m.dump) out.push('🗑 무단 폐기물');
  if (m.fire) out.push('🔥 산불 지대');
  return out;
}

/** 위협요소가 자주 나오는 구획 판정 (엔진 스폰 가중치와 일치) */
function hauntMatch(id: ThreatId, m: SectorMeta, cls: ClassId) {
  switch (id) {
    case 'pest': return m.canyon;
    case 'sludge': return m.river || m.swamp || m.ponds > 0;
    case 'spore': return m.cliff || m.rocks >= 5;
    case 'drone': return !!m.camp || (cls >= 2 && !m.boss);
    case 'dump': return !!m.dump;
    case 'ember': return m.fire;
    case 'logger': case 'firecore': return m.boss && bossKindOf(m.row) === id;
  }
}
/** 출몰 구역 바로가기 대상: 현재 체급의 도달 가능 구획 중 (미정화 우선) */
export function hauntSector(s: Pick<S, 'explore'>, id: ThreatId): number | null {
  const cls = s.explore.cls;
  const cleared = s.explore.cleared[cls];
  const metas = getWorld(cls).sectors.filter((m) => sectorReachable(cleared, m.idx) && hauntMatch(id, m, cls));
  const fresh = metas.find((m) => !cleared.includes(m.idx));
  const hit = fresh ?? metas[0];
  if (hit) return hit.idx;
  // 드론은 어디서든(34초 이후) 출현 — 전용 구역이 없으면 도달 가능한 일반 구획으로 안내
  if (id === 'drone') return getWorld(cls).sectors.find((m) => !m.boss && sectorReachable(cleared, m.idx) && !cleared.includes(m.idx))?.idx ?? null;
  return null;
}
/** 미개봉 조각 상자 구획 추천 */
export function chestSector(s: Pick<S, 'explore'>): number | null {
  const cls = s.explore.cls;
  const cleared = s.explore.cleared[cls], opened = s.explore.opened[cls];
  const m = getWorld(cls).sectors.find((x) => x.deadEnd?.kind === 'fragment' && !opened.includes(x.idx) && sectorReachable(cleared, x.idx));
  return m?.idx ?? null;
}

// ── 지금 가능한 성장 행동 ──
export function vehicleAction(s: S): GrowthAction | null {
  const g = s.garage;
  // 좌석 수가 늘어나는 탈것 구매 우선
  const buy = VEHICLES.filter((v) => !g.owned.includes(v.id) && s.gold >= disc(s, v.price)).sort((a, b) => b.seats - a.seats || b.price - a.price)[0];
  if (buy) return { id: `buy-${buy.id}`, icon: '🚗', area: '차고', text: `${buy.name} 구매 가능`, sub: `${buy.seats}인승 · ${disc(s, buy.price).toLocaleString()} Gold`, target: { tab: 'growth', sub: 'garage', focus: `vehicle:${buy.id}` }, exec: { kind: 'buy', id: buy.id } };
  const v = VEHICLE_MAP[g.selected];
  const st = g.upgrade[g.selected] ?? 0;
  if (v && st < VEHICLE_UPGRADE.maxStage && s.gold >= disc(s, vehicleUpgradeCost(st))) {
    return { id: `up-${v.id}`, icon: '🚗', area: '차고', text: `${v.name} 강화 가능`, sub: `${v.attackName} ${st}→${st + 1}단 · ${disc(s, vehicleUpgradeCost(st)).toLocaleString()} Gold`, target: { tab: 'growth', sub: 'garage', focus: `vehicle:${v.id}` }, exec: { kind: 'upgrade', id: v.id } };
  }
  return null;
}
export function prospectorAction(s: S): GrowthAction | null {
  const g = s.garage;
  const n = seatCount(g.selected, g.license5);
  const seats = g.seats.slice(0, n);
  const hasEmpty = seats.some((x) => !x);
  if (hasEmpty) {
    const pid = Object.keys(s.fragments).find((id) => isComplete(s.fragments, id) && !seats.includes(id) && PROSPECTOR_MAP[id]);
    if (pid) return { id: `seat-${pid}`, icon: '🧩', area: '차고', text: `${PROSPECTOR_MAP[pid].name_ko} 소집 가능`, sub: '10조각 완성 · 빈 좌석에 탑승', target: { tab: 'growth', sub: 'garage', focus: `pros:${pid}` }, exec: { kind: 'seat', id: pid, seat: seats.findIndex((x) => !x) } };
  }
  for (const id of Object.keys(s.fragments)) {
    const st = s.forge[id] ?? 0;
    if (!isComplete(s.fragments, id) || st >= FORGE.maxStage || !PROSPECTOR_MAP[id]) continue;
    const c = forgeCost(st);
    if (s.fragments[id] - FRAGMENTS.complete >= c.frags && s.gold >= disc(s, c.gold)) {
      return { id: `forge-${id}`, icon: '🧩', area: '차고', text: `${PROSPECTOR_MAP[id].name_ko} 단련 가능`, sub: `${st}→${st + 1}단 · 초과 조각 ${c.frags} · ${disc(s, c.gold).toLocaleString()} Gold`, target: { tab: 'growth', sub: 'garage', focus: `pros:${id}` }, exec: { kind: 'forge', id } };
    }
  }
  return null;
}
export function mergeAction(s: S): GrowthAction | null {
  for (let t = MAX_TIER - 1; t >= 1; t--) {
    if (s.inv[t] + s.prem[t] >= 2) return { id: `merge-${t}`, icon: '🌿', area: '성장', text: `${tierLabel(t)} 머지 ${Math.floor((s.inv[t] + s.prem[t]) / 2)}회 가능`, sub: `보유 ${s.inv[t] + s.prem[t]}개 → T${t + 1}`, target: { tab: 'growth', sub: 'merge', focus: `tier:${t}` } };
  }
  return null;
}
/** v4.4 인벤토리 T10 고목 → 정화 구획 성소 식재 (체급 승급 조건) */
export function treeAction(s: S): GrowthAction | null {
  const n = s.inv[MAX_TIER] + s.prem[MAX_TIER];
  const cls = s.explore.cls;
  if (n <= 0 || s.explore.cleared[cls].length === 0) return null;
  const have = treesInClass(s.cells, cls);
  return { id: 'tree', icon: '🌳', area: '월드', text: 'T10 고목 식재 가능', sub: `보유 ${n} · 체급 ${cls} 고목 ${have}/${SCALE_PROMOTION_TREES[cls]}그루`, target: { tab: 'world', sub: 'map', focus: 'promo' } };
}
export function compostAction(s: S): GrowthAction | null {
  if (s.compost.fuelMin > 0) return null;
  let n = 0;
  for (let t = 1; t <= COMPOST.maxTier; t++) n += s.inv[t];
  if (n < 3) return null;
  return { id: 'compost', icon: '🌱', area: '성장', text: '부숙조 가동 가능', sub: `정지 상태 · P1~P2 재료 ×${n}`, target: { tab: 'growth', sub: 'compost', focus: 'compost' } };
}
export function bestiaryAction(s: S): GrowthAction | null {
  const id = THREAT_IDS.find((t) => claimable(t, s.bestiary[t]) > 0);
  if (!id) return null;
  const e = s.bestiary[id];
  return { id: `best-${id}`, icon: '📖', area: '도감', text: '영구 스탯 보너스 수령', sub: `${THREATS[id].name} ${THREATS[id].milestones[e.claimed]}${THREATS[id].boss ? '회' : '마리'} 정화 달성`, target: { tab: 'world', sub: 'bestiary', focus: `threat:${id}` }, exec: { kind: 'claim', id } };
}
export function exploreAction(s: S): GrowthAction | null {
  const idx = chestSector(s);
  if (!idx) return null;
  return { id: 'explore-chest', icon: '🗺️', area: '탐색', text: '미개봉 조각 상자 구획 추천', sub: `구획 ${s.explore.cls}-${idx} · 막다른 길 끝 🧩`, target: { tab: 'world', sub: 'map', sector: idx, focus: 'sector-panel' } };
}

/** 홈 「지금 가능한 업그레이드」 (우선순위 순) */
export function growthActions(s: S): GrowthAction[] {
  const out: GrowthAction[] = [];
  const blocked = frontlineBand(s, frontlineSector(s)) === 'red';
  for (const f of [treeAction, vehicleAction, prospectorAction, bestiaryAction, mergeAction, compostAction]) {
    const a = f(s);
    if (a) out.push(a);
  }
  const ex = exploreAction(s);
  if (ex) {
    if (blocked || out.length === 0) out.splice(Math.min(1, out.length), 0, ex);
    else out.push(ex);
  }
  return out;
}

/** 레드닷: 실제로 지금 실행 가능한 탭·서브탭에만 */
export function redDots(s: S): Record<NavTab | NavSub, boolean> {
  const garage = !!vehicleAction(s) || !!prospectorAction(s);
  const merge = !!mergeAction(s);
  const compost = !!compostAction(s);
  const bestiary = !!bestiaryAction(s);
  const map = !!treeAction(s);
  return {
    home: false, world: bestiary || map, growth: garage || merge || compost, economy: false, me: false,
    map, bestiary, garage, merge, compost,
  };
}

/** 런 실패 시 추천 보강 1~2개 */
export interface BoostTip { label: string; why: string; target: NavTarget }
export function boostTips(s: S): BoostTip[] {
  const tips: BoostTip[] = [];
  const g = s.garage;
  const curSeats = VEHICLE_MAP[g.selected]?.seats ?? 1;
  // 1) 좌석 확장 탈것 → 2) 현재 탈것 개조
  const nextV = VEHICLES.filter((v) => !g.owned.includes(v.id) && v.seats > curSeats).sort((a, b) => a.price - b.price)[0];
  const va = vehicleAction(s);
  if (va?.id.startsWith('buy-')) tips.push({ label: `[${VEHICLE_MAP[va.id.slice(4)].name} 구매]`, why: '좌석 확장 · 화력 증가', target: va.target });
  else if (va) tips.push({ label: `[${VEHICLE_MAP[g.selected].name} 개조]`, why: va.sub ?? '', target: va.target });
  const pa = prospectorAction(s);
  if (pa) tips.push({ label: `[${pa.text.replace(' 가능', '')}]`, why: pa.sub ?? '', target: pa.target });
  // 3) Cell 터렛 지원: P2/P3 머지 → 식재
  if (tips.length < 2) {
    const p2 = [4, 5].find((t) => s.inv[t] + s.prem[t] >= 2);
    const p1 = [3].find((t) => s.inv[t] + s.prem[t] >= 2);
    if (s.planted.P3 < 4 && (s.inv[9] + s.prem[9] > 0)) tips.push({ label: `[${tierLabel(9)} → 구획 Cell 식재]`, why: 'Cell CFR → 전장 공격력 · 씨앗 터렛 +1', target: { tab: 'growth', sub: 'merge', focus: 'cell-plant' } });
    else if (p2) tips.push({ label: '[P2 양치식물 머지]', why: `T${p2} → T${p2 + 1} · 포자 장판·터렛 지원 강화`, target: { tab: 'growth', sub: 'merge' } });
    else if (p1) tips.push({ label: '[P1 → P2 경계 머지]', why: 'T3 → T4 양치식물 진입', target: { tab: 'growth', sub: 'merge' } });
  }
  // 4) 조각 파밍
  if (tips.length < 2) {
    const idx = chestSector(s);
    if (idx) tips.push({ label: '[막다른 길 상자에서 위인 조각 파밍]', why: `구획 ${s.explore.cls}-${idx} · 미완성 위인 즉석 합류`, target: { tab: 'world', sub: 'map', sector: idx } });
  }
  // 5) Gold 목표
  if (tips.length < 2 && nextV) tips.push({ label: `[${nextV.name} 확보 목표]`, why: `${nextV.seats}인승 · ${(disc(s, nextV.price) - s.gold).toLocaleString()} Gold 부족 — 하위 구획 자동 소탕·재출격으로 확보`, target: { tab: 'growth', sub: 'garage' } });
  return tips.slice(0, 2);
}

export function classLabel(cls: ClassId) {
  return `체급 ${cls} · ${CLASSES[cls].area}`;
}
export const rowLabel = (idx: number) => `${sectorRow(idx) + 1}행`;

// ── v4.3 다음 목표 트래커 ──
export interface Goal {
  /** 'now' 지금 가능 · 'recruit' 소집 가능 · 'goal' 진행 목표 · 'sortie' 출격 */
  kind: 'now' | 'recruit' | 'goal' | 'sortie';
  tag: string;
  text: string;
  cta: string;
  target: NavTarget;
  /** 진행 목표 달성률 (0~1) */
  pct?: number;
}
/** growthNav 최우선 목표 1개 — 헤더 아래 고정 트래커 */
export function nextGoal(s: S): Goal {
  const g = s.garage;
  const front = frontlineSector(s);
  const band = frontlineBand(s, front);
  // 1) 소집 가능 (10조각 완성 + 빈 좌석)
  const pa = prospectorAction(s);
  if (pa?.exec?.kind === 'seat') {
    const pid = pa.exec.id;
    return { kind: 'recruit', tag: '소집 가능', text: `${PROSPECTOR_MAP[pid].name_ko} ${Math.min(FRAGMENTS.complete, s.fragments[pid] ?? 0)}/${FRAGMENTS.complete} 조각`, cta: '차고에서 탑승', target: pa.target };
  }
  // 2) 지금 실행 가능한 성장 행동
  const now = [treeAction(s), vehicleAction(s), pa, bestiaryAction(s), mergeAction(s), compostAction(s)].find(Boolean);
  if (now) return { kind: 'now', tag: '지금 가능', text: now.text.replace(/ 가능$/, ''), cta: '바로 하기', target: now.target };
  // 3) 좌석 확장 탈것 Gold 목표
  const curSeats = VEHICLE_MAP[g.selected]?.seats ?? 1;
  const nextV = VEHICLES.filter((v) => !g.owned.includes(v.id) && v.seats > curSeats).sort((a, b) => a.price - b.price)[0];
  if (nextV) {
    const need = disc(s, nextV.price);
    return {
      kind: 'goal', tag: band === 'red' ? '관문 돌파 목표' : '다음 목표',
      text: `${nextV.seats}인승 ${nextV.name} 구매 (Gold ${Math.floor(s.gold).toLocaleString()} / ${need.toLocaleString()})`,
      cta: '차고', target: { tab: 'growth', sub: 'garage', focus: `vehicle:${nextV.id}` }, pct: Math.min(1, s.gold / Math.max(1, need)),
    };
  }
  // 4) 소집 직전 위인 조각 목표
  const near = Object.entries(s.fragments).filter(([id, f]) => PROSPECTOR_MAP[id] && f > 0 && f < FRAGMENTS.complete).sort((a, b) => b[1] - a[1])[0];
  const chest = chestSector(s);
  if (near && chest) {
    return { kind: 'goal', tag: '소집 목표', text: `${PROSPECTOR_MAP[near[0]].name_ko} ${near[1]}/${FRAGMENTS.complete} 조각 · 구획 ${s.explore.cls}-${chest} 조각 상자`, cta: '탐험 맵', target: { tab: 'world', sub: 'map', sector: chest, focus: 'sector-panel' }, pct: near[1] / FRAGMENTS.complete };
  }
  // 5) 최전선 출격
  return { kind: 'sortie', tag: '다음 목표', text: `최전선 구획 ${s.explore.cls}-${front} 정화`, cta: '출격', target: { tab: 'home', focus: 'cta-sortie' } };
}
