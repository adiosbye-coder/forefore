// v4.1 시드 기반 절차적 지형 생성기 — 체급별 10×10(100구획) 탐험·관문 맵
import { CLASSES, MAP, isBossSector, sectorIdx, type ClassId } from '../data/sectors_config';

export const T = {
  GROUND: 0,
  WALL: 1, // 덩굴 벽 · 돌무더기 (통과 불가)
  CLIFF: 2, // 우회 언덕(절벽): 지상 적 우회, 비행만 직선 통과
  WATER: 3, // 강·습지 (육상 -45%)
  SHALLOW: 4, // 얕은 여울 (정상 속도)
  FIRE: 5, // 산불 지대 (지속 피해)
  CAMP: 6, // 불법 벌목 기지 구조물 (통과 불가)
  GATE: 7, // 관문 바리케이드 (런타임 전용, 파괴 시 GROUND)
} as const;
export type Tile = (typeof T)[keyof typeof T];

export type ChestKind = 'fragment' | 'golden';
export interface SectorMeta {
  idx: number;
  col: number;
  row: number;
  boss: boolean;
  canyon: boolean;
  river: boolean;
  swamp: boolean;
  cliff: boolean;
  ponds: number;
  rocks: number;
  fire: boolean;
  camp: { tx: number; ty: number } | null;
  deadEnd: { tx: number; ty: number; kind: ChestKind } | null;
  joinSpot: { tx: number; ty: number } | null;
  /** v4.2 무단 폐기물 더미 위치 */
  dump: { tx: number; ty: number } | null;
  features: string[];
}

export interface WorldMap {
  cls: ClassId;
  W: number; // 타일 단위 가로/세로
  tiles: Uint8Array;
  /** v4.2 밝은 오솔길(통로·광장) 마스크 — 렌더 전용 */
  paths: Uint8Array;
  sectors: SectorMeta[]; // index = idx - 1
}

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map<ClassId, WorldMap>();

/** 체급별 월드 지형 (결정적 · 메모이즈) */
export function getWorld(cls: ClassId): WorldMap {
  const hit = cache.get(cls);
  if (hit) return hit;
  const S = MAP.sectorTiles;
  const W = MAP.cols * S;
  const tiles = new Uint8Array(W * W);
  const paths = new Uint8Array(W * W);
  const sectors: SectorMeta[] = [];
  for (let row = 0; row < MAP.rows; row++) {
    for (let col = 0; col < MAP.cols; col++) {
      sectors.push(genSector(cls, col, row, tiles, paths, W));
    }
  }
  const world = { cls, W, tiles, paths, sectors };
  cache.set(cls, world);
  return world;
}

function genSector(cls: ClassId, col: number, row: number, tiles: Uint8Array, paths: Uint8Array, W: number): SectorMeta {
  const S = MAP.sectorTiles;
  const idx = sectorIdx(col, row);
  const spec = CLASSES[cls];
  const tw = spec.terrain;
  const rnd = mulberry32(spec.seed * 1000 + idx * 7919);
  const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const ox = col * S, oy = row * S;
  const L = new Uint8Array(S * S); // local
  const PM = new Uint8Array(S * S); // 오솔길 마스크
  const at = (x: number, y: number) => L[y * S + x];
  const put = (x: number, y: number, v: number) => { if (x >= 0 && y >= 0 && x < S && y < S) L[y * S + x] = v; };
  const rect = (x0: number, y0: number, x1: number, y1: number, v: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, v); };
  const blob = (cx: number, cy: number, r: number, v: number) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + rnd() * r) put(x, y, v);
  };

  const meta: SectorMeta = {
    idx, col, row, boss: isBossSector(idx), canyon: false, river: false, swamp: false, cliff: false,
    ponds: 0, rocks: 0, fire: false, camp: null, deadEnd: null, joinSpot: null, dump: null, features: [],
  };
  const G0 = 10, G1 = G0 + MAP.gateWidth - 1; // 관문 통로 10~13

  // 1) 좁은 길목(협곡): 내부를 덩굴 벽으로 메우고 4타일 십자 통로만 남김
  if (!meta.boss && rnd() < tw.canyon) {
    meta.canyon = true;
    rect(1, 1, S - 2, S - 2, T.WALL);
  }
  // 2) 돌무더기·덩굴 벽
  const rocks = ri(tw.rocks[0], tw.rocks[1]);
  for (let i = 0; i < rocks; i++) blob(ri(3, S - 4), ri(3, S - 4), 0.8 + rnd() * 1.4, T.WALL);
  meta.rocks = rocks;
  // 3) 작은 웅덩이
  const ponds = ri(tw.ponds[0], tw.ponds[1]);
  for (let i = 0; i < ponds; i++) blob(ri(3, S - 4), ri(3, S - 4), 1 + rnd() * 1.3, T.WATER);
  meta.ponds = ponds;
  // 4) 강·습지 + 얕은 여울
  if (rnd() < tw.river) {
    meta.river = true;
    const wid = ri(tw.riverWidth[0], tw.riverWidth[1]);
    const horiz = rnd() < 0.5;
    const base = ri(5, S - 6 - wid);
    const amp = rnd() * 2.2, ph = rnd() * 6;
    for (let k = 1; k < S - 1; k++) {
      const off = Math.round(Math.sin(k * 0.35 + ph) * amp);
      for (let j = 0; j < wid; j++) horiz ? put(k, base + off + j, T.WATER) : put(base + off + j, k, T.WATER);
    }
    // 여울 1~2곳
    const fords = ri(1, 2);
    for (let f = 0; f < fords; f++) {
      const k0 = ri(2, S - 7);
      for (let k = k0; k < k0 + 4; k++) for (let j = -1; j < wid + 1; j++) {
        const off = Math.round(Math.sin(k * 0.35 + ph) * amp);
        const x = horiz ? k : base + off + j, y = horiz ? base + off + j : k;
        if (at(x, y) === T.WATER) put(x, y, T.SHALLOW);
      }
    }
    // 습지 덩어리
    if (rnd() < 0.5) { meta.swamp = true; blob(ri(4, S - 5), ri(4, S - 5), 2 + rnd() * 1.5, T.WATER); }
  }
  // 5) 우회 언덕(절벽) 띠 + 경사로
  if (rnd() < tw.cliff) {
    meta.cliff = true;
    const horiz = rnd() < 0.5;
    const base = ri(4, S - 5 - tw.cliffThick);
    const from = ri(1, 5), to = ri(S - 6, S - 2);
    for (let k = from; k <= to; k++) for (let j = 0; j < tw.cliffThick; j++) horiz ? put(k, base + j, T.CLIFF) : put(base + j, k, T.CLIFF);
    // 경사로 (3타일)
    const r0 = ri(from + 1, Math.max(from + 1, to - 4));
    for (let k = r0; k < r0 + 3; k++) for (let j = 0; j < tw.cliffThick; j++) horiz ? put(k, base + j, T.GROUND) : put(base + j, k, T.GROUND);
  }
  // 6) 산불 지대
  if (rnd() < tw.fire) {
    meta.fire = true;
    const n = ri(2, 4);
    for (let i = 0; i < n; i++) blob(ri(3, S - 4), ri(3, S - 4), 1.2 + rnd() * 1.6, T.FIRE);
  }

  // 7) 십자 통로 + 중앙 광장 (관문 연결 보장 · 강은 여울로 변환)
  const carve = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < S && y < S) PM[y * S + x] = 1;
    const v = at(x, y);
    if (v === T.WATER) put(x, y, T.SHALLOW);
    else if (v !== T.SHALLOW) put(x, y, T.GROUND);
  };
  for (let y = 1; y < S - 1; y++) for (let x = G0; x <= G1; x++) carve(x, y);
  for (let x = 1; x < S - 1; x++) for (let y = G0; y <= G1; y++) carve(x, y);
  const plaza = meta.boss ? 6 : 3;
  for (let y = 12 - plaza; y < 12 + plaza; y++) for (let x = 12 - plaza; x < 12 + plaza; x++) carve(x, y);
  if (meta.boss) for (let y = 12 - plaza; y < 12 + plaza; y++) for (let x = 12 - plaza; x < 12 + plaza; x++) put(x, y, T.GROUND);

  // 8) 불법 벌목 기지 (구조물 3×3, 통로 밖)
  if (!meta.boss && rnd() < tw.camp) {
    const q = [[3, 15], [18, 3], [3, 3], [18, 15]][ri(0, 3)];
    rect(q[0], q[1], q[0] + 2, q[1] + 2, T.CAMP);
    meta.camp = { tx: ox + q[0] + 1, ty: oy + q[1] + 1 };
  }

  // 9) 막다른 곳(Dead-End): 사분면을 막고 한쪽 입구만 있는 4타일 통로 끝에 상자
  if (!meta.boss && rnd() < tw.deadEnd) {
    const quad = ri(0, 3);
    const left = quad % 2 === 0, top = quad < 2;
    const qx0 = left ? 1 : 14, qx1 = left ? 9 : 22;
    const qy0 = top ? 1 : 14, qy1 = top ? 9 : 22;
    rect(qx0, qy0, qx1, qy1, T.WALL);
    const cy0 = top ? 3 : 17; // 통로 행 (4타일)
    const inner = left ? 9 : 14; // 십자 통로와 맞닿는 열
    const end = left ? 2 : 21;
    for (let y = cy0; y < cy0 + 4; y++) {
      for (let x = Math.min(inner, end); x <= Math.max(inner, end); x++) { put(x, y, T.GROUND); PM[y * S + x] = 1; }
    }
    const kind: ChestKind = rnd() < 0.6 ? 'fragment' : 'golden';
    meta.deadEnd = { tx: ox + end + (left ? 0.5 : 0.5), ty: oy + cy0 + 2, kind };
    if (meta.camp && Math.abs(meta.camp.tx - ox - (left ? 4 : 19)) < 6 && Math.abs(meta.camp.ty - oy - (top ? 4 : 19)) < 6) meta.camp = null;
  }

  // 10) 외곽 경계 + 관문 개구부 (이웃 구획이 있을 때만)
  for (let k = 0; k < S; k++) { put(k, 0, T.WALL); put(k, S - 1, T.WALL); put(0, k, T.WALL); put(S - 1, k, T.WALL); }
  for (let k = G0; k <= G1; k++) {
    if (row > 0) { put(k, 0, T.GROUND); PM[k] = 1; }
    if (row < MAP.rows - 1) { put(k, S - 1, T.GROUND); PM[(S - 1) * S + k] = 1; }
    if (col > 0) { put(0, k, T.GROUND); PM[k * S] = 1; }
    if (col < MAP.cols - 1) { put(S - 1, k, T.GROUND); PM[k * S + S - 1] = 1; }
  }

  // 11) 위인 합류 스팟
  if (!meta.boss && rnd() < tw.joinSpot) {
    for (let tries = 0; tries < 20; tries++) {
      const x = ri(4, S - 5), y = ri(4, S - 5);
      if (at(x, y) === T.GROUND && (Math.abs(x - 12) > 2 || Math.abs(y - 12) > 2)) { meta.joinSpot = { tx: ox + x + 0.5, ty: oy + y + 0.5 }; break; }
    }
  }

  // 12) v4.2 무단 폐기물 더미 (구조물형 위협 · 통로 밖 평지)
  if (!meta.boss && rnd() < tw.dump) {
    for (let tries = 0; tries < 30; tries++) {
      const x = ri(3, S - 4), y = ri(3, S - 4);
      if (at(x, y) === T.GROUND && !PM[y * S + x] && (Math.abs(x - 12) > 3 || Math.abs(y - 12) > 3)) { meta.dump = { tx: ox + x + 0.5, ty: oy + y + 0.5 }; break; }
    }
  }

  // 기록
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    tiles[(oy + y) * W + ox + x] = L[y * S + x];
    const v = L[y * S + x];
    paths[(oy + y) * W + ox + x] = PM[y * S + x] && (v === T.GROUND) ? 1 : 0;
  }

  const f = meta.features;
  if (meta.boss) f.push('관문 보스');
  if (meta.canyon) f.push('좁은 길목');
  if (meta.deadEnd) f.push(meta.deadEnd.kind === 'fragment' ? '막다른 곳 · 위인 조각 상자' : '막다른 곳 · 황금 양분 상자');
  if (meta.river) f.push(meta.swamp ? '강·습지' : '강');
  if (meta.cliff) f.push('우회 언덕');
  if (meta.ponds > 0 && !meta.river) f.push('웅덩이');
  if (meta.camp) f.push('불법 벌목 기지');
  if (meta.fire) f.push('산불 지대');
  if (meta.joinSpot) f.push('위인 합류 스팟');
  if (meta.dump) f.push('무단 폐기물');
  if (f.length === 0) f.push('덩굴 숲');
  return meta;
}
