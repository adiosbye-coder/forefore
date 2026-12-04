import { useState } from 'react';
import { FORGE, FRAGMENTS, PROSPECTOR_ROLES, ROLES, WEAPONS, forgeCost, joinPowerMult, rangeLabel, weaponDps, type RoleId } from '../data/prospector_weapons';
import { ProspectorCompare, RoleBadge } from '../components/ProspectorCompare';
import { MAX_SQUAD, VEHICLES, VEHICLE_MAP, VEHICLE_UPGRADE, seatCount, vehicleMults, vehicleUpgradeCost } from '../data/vehicles_mvp';
import { PROSPECTORS } from '../engine/deckModifiers';
import { Portrait } from '../components/Portrait';
import { isComplete, useGameStore, useMods } from '../store/useGameStore';
import { Dot } from '../nav';

/** v4.1 차고 — 탈것 구매·업그레이드 · 1~4(+1)인 탑승 슬롯 · 위인 조각 · 단련 */
export function GarageScreen() {
  const garage = useGameStore((s) => s.garage);
  const fragments = useGameStore((s) => s.fragments);
  const forge = useGameStore((s) => s.forge);
  const gold = useGameStore((s) => s.gold);
  const buyVehicle = useGameStore((s) => s.buyVehicle);
  const selectVehicle = useGameStore((s) => s.selectVehicle);
  const upgradeVehicle = useGameStore((s) => s.upgradeVehicle);
  const setSeat = useGameStore((s) => s.setSeat);
  const toggleLicense = useGameStore((s) => s.toggleLicense);
  const forgeProspector = useGameStore((s) => s.forgeProspector);
  const mods = useMods();
  const [pickSeat, setPickSeat] = useState<number | null>(null);
  const [licenseModal, setLicenseModal] = useState(false);
  const [cmp, setCmp] = useState<{ seat: number; cand: string } | null>(null);
  const [roleFilter, setRoleFilter] = useState<RoleId | 'all'>('all');

  const v = VEHICLE_MAP[garage.selected];
  const baseSeats = v.seats;
  const seats = seatCount(garage.selected, garage.license5);
  const disc = (n: number) => Math.ceil(n * (1 - mods.goldDiscount));

  const sorted = [...PROSPECTORS].sort((a, b) => (fragments[b.id] ?? 0) - (fragments[a.id] ?? 0)).filter((p) => roleFilter === 'all' || PROSPECTOR_ROLES[p.id]?.role === roleFilter);
  const seated = garage.seats.slice(0, seats).filter((x): x is string => !!x);
  /** 좌석 선택 중 위인 탭: 빈 좌석 → 즉시 탑승 · 점유 좌석 → 비교 모달 */
  const pickFor = (pid: string) => {
    if (pickSeat === null) return;
    const cur = garage.seats[pickSeat];
    if (cur && cur !== pid) { setCmp({ seat: pickSeat, cand: pid }); return; }
    setSeat(pickSeat, pid); setPickSeat(null);
  };

  return (
    <div className="screen">
      <div className="card" data-focus="squad">
        <div className="card-head">
          <span className="card-title">🚗 탐험 스쿼드 (전장 출격)</span>
          <span className="muted-sm">{v.icon} {v.name} · 탑승 {garage.seats.slice(0, seats).filter(Boolean).length} / {seats}석</span>
        </div>
        <div className="role-desc">차고 좌석 위인만 60초 런에 함께 출격합니다. <b>런 중 동시 탑승도 현재 탈것 좌석 수({seats}석)까지</b> — 만석이면 필드에서 만난 위인과 교체할지 고를 수 있습니다. 상단 3슬롯 「거점 담당」은 머지·부숙·Cell 효과 전용입니다.</div>
        <div className="seat-row">
          {Array.from({ length: MAX_SQUAD }).map((_, i) => {
            const isLicense = i === baseSeats;
            const active = i < seats;
            const pid = active ? garage.seats[i] : null;
            if (!active) {
              if (i === baseSeats && !garage.license5) {
                return (
                  <button key={i} className="seat locked license" onClick={() => setLicenseModal(true)}>
                    <span className="seat-lock">🔒</span>
                    <small>5번째<br />보조석</small>
                  </button>
                );
              }
              return <div key={i} className="seat off"><small>—</small></div>;
            }
            return (
              <button key={i} className={`seat ${pickSeat === i ? 'picking' : ''} ${isLicense && garage.license5 ? 'license-on' : ''}`} onClick={() => setPickSeat(pickSeat === i ? null : i)}>
                {pid ? <Portrait id={pid} size={40} /> : <div className="seat-empty">+</div>}
                {!pid && Object.keys(fragments).some((id) => isComplete(fragments, id) && !garage.seats.slice(0, seats).includes(id)) && <Dot on />}
                <small>{i === 0 ? '★ 리더' : isLicense && garage.license5 ? '보조석' : `${i + 1}번석`}</small>
                {pid && <span className="seat-x" onClick={(e) => { e.stopPropagation(); setSeat(i, null); }}>×</span>}
              </button>
            );
          })}
        </div>
        <div className="hint">
          {pickSeat !== null ? `▼ 아래 명단에서 소집 완료(10조각) 위인을 탭하면 ${pickSeat + 1}번석에 탑승` : '슬롯 탭 → 위인 선택. 1번 리더와 탈것 기본 공격만 이펙트 100%, 2~5번 동승 위인은 40% 실루엣으로 감쇠됩니다.'}
        </div>
        {garage.license5 && (
          <button className="btn btn-ghost btn-xs" onClick={toggleLicense}>Private License 슬롯 잠금 (테스트 토글)</button>
        )}
      </div>

      <div className="section-title">탈것</div>
      <div className="vehicle-list">
        {VEHICLES.map((veh) => {
          const owned = garage.owned.includes(veh.id);
          const sel = garage.selected === veh.id;
          const st = garage.upgrade[veh.id] ?? 0;
          const vm = vehicleMults(st);
          return (
            <div key={veh.id} data-focus={`vehicle:${veh.id}`} className={`vehicle-card ${sel ? 'sel' : ''} ${owned ? '' : 'locked'}`}>
              <div className="veh-icon">{veh.icon}</div>
              <div className="veh-body">
                <div className="veh-top">
                  <b>{veh.name}</b>
                  <span className="seat-chip">{veh.seats}인승</span>
                  {sel && <span className="in-slot">탑승 중</span>}
                </div>
                <div className="veh-desc">{veh.desc}</div>
                <div className="veh-atk">⚔ {veh.attackName}{owned && st > 0 ? ` · ${st}단 위력 ×${vm.dmg.toFixed(2)} · 쿨 ×${vm.cd.toFixed(2)}` : ''}</div>
                <div className="btn-row">
                  {!owned && <button className="btn btn-accent btn-xs" disabled={gold < disc(veh.price)} onClick={() => buyVehicle(veh.id)}>구매 {disc(veh.price).toLocaleString()} Gold<Dot on={gold >= disc(veh.price)} /></button>}
                  {owned && !sel && <button className="btn btn-primary btn-xs" onClick={() => selectVehicle(veh.id)}>탑승</button>}
                  {owned && (st < VEHICLE_UPGRADE.maxStage
                    ? <button className="btn btn-ghost btn-xs" onClick={() => upgradeVehicle(veh.id)}>기본 공격 강화 {st}→{st + 1}단 · {disc(vehicleUpgradeCost(st)).toLocaleString()} Gold<Dot on={sel && gold >= disc(vehicleUpgradeCost(st))} /></button>
                    : <span className="forge-max">최대 강화</span>)}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="section-title">위인 조각 명단 · 4대 역할군</div>
      <div className="role-filter">
        <button className={roleFilter === 'all' ? 'on' : ''} onClick={() => setRoleFilter('all')}>전체 14</button>
        {(Object.keys(ROLES) as RoleId[]).map((r) => (
          <button key={r} className={roleFilter === r ? 'on' : ''} style={{ ['--rc' as string]: ROLES[r].color }} onClick={() => setRoleFilter(r)}>
            {ROLES[r].icon} {ROLES[r].name}
          </button>
        ))}
      </div>
      <div className="roster">
        {sorted.map((p) => {
          const have = fragments[p.id] ?? 0;
          const done = isComplete(fragments, p.id);
          const st = forge[p.id] ?? 0;
          const c = forgeCost(st);
          const seatIdx = garage.seats.slice(0, seats).indexOf(p.id);
          return (
            <div
              key={p.id}
              data-focus={`pros:${p.id}`}
              className={`roster-card ${done ? 'done' : have > 0 ? 'partial' : 'none'} ${pickSeat !== null && done ? 'pickable' : ''}`}
              onClick={() => { if (pickSeat !== null && done) pickFor(p.id); }}
            >
              <Portrait id={p.id} size={40} />
              <div className="roster-body">
                <div className="roster-top">
                  <b>{p.name_ko}</b>
                  {seatIdx >= 0 && <span className="in-slot">{seatIdx + 1}번석</span>}
                </div>
                <div className="frag-bar"><span style={{ width: `${Math.min(100, (have / FRAGMENTS.complete) * 100)}%` }} /><i>{Math.min(have, FRAGMENTS.complete)}/{FRAGMENTS.complete}조각{done && have > FRAGMENTS.complete ? ` · 초과 ${have - FRAGMENTS.complete}` : ''}</i></div>
                <div className="roster-meta">
                  {done ? <>소집 완료 · 단련 {st}/{FORGE.maxStage}단</> : have > 0 ? <>미완성 · 필드 합류 시 공격력 ×{joinPowerMult(have).toFixed(2)}</> : <>미보유 · 필드에서 조우 가능</>}
                </div>
                <div className="roster-weapon">⚔ {WEAPONS[p.id]?.name} <RoleBadge pid={p.id} small /></div>
                <div className="roster-role">
                  DPS <b>{Math.round(weaponDps(p.id, st, Math.max(1, have)))}</b> · 사거리 {rangeLabel(PROSPECTOR_ROLES[p.id]?.range ?? 0)} {PROSPECTOR_ROLES[p.id]?.range} · {PROSPECTOR_ROLES[p.id]?.special}
                </div>
                {done && st < FORGE.maxStage && (
                  <button className="btn btn-accent btn-xs" onClick={(e) => { e.stopPropagation(); forgeProspector(p.id); }}>
                    [단련 승급] 초과 조각 {c.frags} · {disc(c.gold).toLocaleString()} Gold
                    <Dot on={have - FRAGMENTS.complete >= c.frags && gold >= disc(c.gold)} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {cmp && garage.seats[cmp.seat] && (
        <div className="modal-backdrop" onClick={() => setCmp(null)}>
          <div className="modal swap-modal v44" onClick={(e) => e.stopPropagation()}>
            <div className="modal-kicker">차고 · {cmp.seat === 0 ? '★ 리더석' : `${cmp.seat + 1}번석`} 교체 비교</div>
            <ProspectorCompare
              cur={{ pid: garage.seats[cmp.seat]!, forge: forge[garage.seats[cmp.seat]!] ?? 0, frags: fragments[garage.seats[cmp.seat]!] ?? 0 }}
              next={{ pid: cmp.cand, forge: forge[cmp.cand] ?? 0, frags: fragments[cmp.cand] ?? 0 }}
              members={seated}
            />
            <button className="btn btn-accent btn-block" onClick={() => { setSeat(cmp.seat, cmp.cand); setCmp(null); setPickSeat(null); }}>[교체 탑승]</button>
            <button className="btn btn-ghost btn-block" onClick={() => setCmp(null)}>현재 좌석 유지</button>
          </div>
        </div>
      )}

      {licenseModal && (
        <div className="modal-backdrop" onClick={() => setLicenseModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-kicker">차고 · 5번째 보조석</div>
            <div className="modal-title">Private License 영구 슬롯</div>
            <p className="hint">모든 탈것에 보조석 1석을 영구 추가합니다 (최대 5인 동승).<br />MVP 내부 테스트 빌드에서는 결제 없이 즉시 개방됩니다.</p>
            <button className="btn btn-primary btn-block" onClick={() => { toggleLicense(); setLicenseModal(false); }}>[Private License 영구 슬롯 해금] 테스트 개방</button>
            <button className="btn btn-ghost btn-block" onClick={() => setLicenseModal(false)}>닫기</button>
          </div>
        </div>
      )}
    </div>
  );
}
