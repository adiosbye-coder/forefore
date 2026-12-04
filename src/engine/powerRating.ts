// v4.1 체력바 상성 판독 — 내 전투력(추정 DPS) vs 구획 위협도
import { SURVIVOR, type PhaseId } from '../data/game_constants';
import { WEAPONS, forgeMults, joinPowerMult, type WeaponKind } from '../data/prospector_weapons';
import { SECTOR_RULES, bandOf, durabilityScale, sectorScale, type ClassId, type PowerBand } from '../data/sectors_config';
import { VEHICLE_MAP, vehicleMults } from '../data/vehicles_mvp';

const AREA_KINDS = new Set<WeaponKind>(['rain', 'scythe', 'hammer', 'bell', 'heal', 'multiplier', 'hand', 'aura', 'roots']);

export interface SquadMemberInput { pid: string; frags: number; forge: number }
import type { Absorbed } from '../data/threats';
export type { Absorbed } from '../data/threats';
export { EMPTY_ABSORBED } from '../data/threats';

/** 기본 상태(각성 전) 스쿼드 추정 DPS × 생존력 */
export function squadPower(members: SquadMemberInput[], vehicleId: string, vehicleStage: number, absorbed: Absorbed) {
  let dps = 0;
  for (const m of members) {
    const w = WEAPONS[m.pid];
    if (!w) continue;
    const f = forgeMults(m.forge);
    const area = AREA_KINDS.has(w.kind) ? 1.6 : 1;
    const per = w.kind === 'aura' ? 2 : w.baseCount;
    dps += (w.baseDmg * f.dmg * joinPowerMult(m.frags) * per * area) / (w.baseCd * f.cd);
  }
  const v = VEHICLE_MAP[vehicleId];
  if (v) {
    const vm = vehicleMults(vehicleStage);
    const area = v.attack === 'mortar' || v.attack === 'splash' ? 1.6 : 1;
    dps += (v.baseDmg * vm.dmg * v.baseCount * area * (v.attack === 'shotgun' ? 0.6 : 1)) / (v.baseCd * vm.cd);
  }
  const hp = SURVIVOR.playerHp + absorbed.hp;
  return dps * (1 + absorbed.atkPct / 100) * Math.sqrt(hp / 100);
}

/** 구획 일반 적 위협도 */
export function sectorThreat(cls: ClassId, idx: number, phase: PhaseId) {
  const pc = SURVIVOR.phase[phase];
  const sc = sectorScale(cls, idx);
  return 30 * durabilityScale(cls, idx) * pc.hpMult * pc.spawnMult * Math.sqrt(pc.dmgMult * Math.sqrt(sc));
}
/** 관문 보스 위협도 (≈ 20초 안에 격파하는 데 필요한 DPS) */
export function bossThreat(cls: ClassId, idx: number, phase: PhaseId) {
  const pc = SURVIVOR.phase[phase];
  return (SECTOR_RULES.gateBossHp * durabilityScale(cls, idx) * pc.hpMult) / 20;
}

export function sectorBand(power: number, cls: ClassId, idx: number, phase: PhaseId, boss: boolean): PowerBand {
  const threat = boss ? bossThreat(cls, idx, phase) : sectorThreat(cls, idx, phase);
  return bandOf(power / threat);
}
