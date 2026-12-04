import { APP_VERSION, SPEED_OPTIONS } from '../data/game_constants';
import { CLASS_IDS, CLASSES, SCALE_PROMOTION_TREES } from '../data/sectors_config';
import { getActiveEngine } from '../game/survivorEngine';
import { treesInClass, useGameStore } from '../store/useGameStore';

/** 디버그/테스트 패널 — 버전 뱃지 3회 연속 탭으로 오픈 */
export function MDebugDrawer({ onClose }: { onClose: () => void }) {
  const s = useGameStore();

  const buildLog = () => {
    const { runs, merges } = s.log;
    return {
      app: APP_VERSION,
      exportedAt: new Date().toISOString(),
      gameMinutesElapsed: Math.round(s.gameTime / 60_000),
      deck: s.deck,
      unlocked: s.unlocked,
      deckSwaps: s.log.deckSwaps,
      merges,
      mergeTotal: merges.success + merges.great + merges.fail,
      synergyTriggers: s.log.synergyTriggers,
      s08Runs: { ...runs, winRate: runs.sessions ? +(runs.victories / runs.sessions).toFixed(3) : 0 },
      forges: s.log.forges,
      explore: { ...s.log.explore, cls: s.explore.cls, unlockedCls: s.explore.unlockedCls, cleared: s.explore.cleared },
      fragments: s.fragments,
      garage: s.garage,
      absorbed: s.absorbed,
      bestiary: s.bestiary,
      forgeStages: s.forge,
      skips: s.log.skips,
      compostInputs: s.log.compostInputs,
      harvests: s.log.harvests,
      t10Planted: s.log.t10Planted,
      planted: s.planted,
      cells: s.cells,
      plantDex: s.plantDex,
      treeBag: s.treeBag,
      cellPlants: s.log.cellPlants,
      promotions: s.log.promotions,
      carbonG: Math.round(s.carbonG),
      startedAt: s.log.startedAt,
    };
  };

  const doExport = async () => {
    const json = JSON.stringify(buildLog(), null, 2);
    try {
      await navigator.clipboard.writeText(json);
      s.pushToast('success', '테스트 로그 클립보드 복사');
    } catch {
      s.pushToast('warn', '클립보드 복사 실패 — 다운로드만 진행');
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forefore-testlog-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <b>Debug · {APP_VERSION}</b>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button>
        </div>

        <section>
          <h4>시간 배속</h4>
          <div className="btn-row">
            {SPEED_OPTIONS.map((n) => (
              <button key={n} className={`btn btn-sm ${s.speed === n ? 'btn-primary' : 'btn-ghost'}`} onClick={() => s.setSpeed(n)}>×{n}</button>
            ))}
          </div>
          <p className="hint">쿨다운 · Nursery 생산 · 부숙 타이머에 즉시 적용</p>
        </section>

        <section>
          <h4>위인</h4>
          <div className="btn-row">
            <button className="btn btn-sm btn-accent" onClick={() => { s.unlockAll(); s.pushToast('success', '위인 14인 전체 해금'); }}>전체 해금</button>
            <button className="btn btn-sm btn-ghost" onClick={() => { s.resetUnlocks(); s.pushToast('info', '해금 초기화 (초기 4인)'); }}>해금 초기화</button>
          </div>
        </section>

        <section>
          <h4>v4.1 탐험 · 스쿼드</h4>
          <div className="btn-row">
            {CLASS_IDS.map((c) => (
              <button key={c} className={`btn btn-sm ${s.explore.cls === c ? 'btn-primary' : 'btn-ghost'}`} onClick={() => s.cheatClass(c)}>
                {c === 3 ? '체급 3-10ha' : `체급 ${c}`}
              </button>
            ))}
          </div>
          <p className="hint">체급 즉시 전환 · 현재 {CLASSES[s.explore.cls].name}</p>
          <div className="btn-grid">
            <button className="btn btn-sm btn-accent" onClick={() => s.cheatFragmentsAll()}>전 위인 +10조각 (전체 완성)</button>
            <button className="btn btn-sm btn-accent" onClick={() => s.cheatVehiclesAll()}>전 탈것 해금</button>
            <button className={`btn btn-sm ${s.garage.license5 ? 'btn-primary' : 'btn-ghost'}`} onClick={() => s.toggleLicense()}>
              Private License 5슬롯 {s.garage.license5 ? 'ON' : 'OFF'}
            </button>
            <button
              className="btn btn-sm btn-danger"
              onClick={() => {
                const eng = getActiveEngine();
                if (eng) { eng.debugSpawnBoss(); onClose(); }
                else { s.setBossTestNext(true); s.pushToast('info', '보스 스폰 예약', ['다음 출격 시 시작 구획에 보스 스폰']); }
              }}
            >
              현재 구역 보스 스폰 테스트
            </button>
          </div>
          <p className="hint">런 중에는 상단 남은 시간 숫자 3회 연속 탭으로 이 패널을 엽니다</p>
        </section>

        <section>
          <h4>v4.2 생태 위협 · 관문</h4>
          <div className="btn-grid">
            <button className="btn btn-sm btn-accent" onClick={() => s.cheatBestiary(50)}>도감 전 위협 +50 정화</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatBestiary(200)}>도감 전 위협 +200 정화</button>
            <button
              className="btn btn-sm btn-danger"
              onClick={() => {
                const eng = getActiveEngine();
                if (eng) { eng.debugSpawnThreats(); onClose(); }
                else s.pushToast('info', '런 중에만 사용 가능', ['출격 후 시간 숫자 3회 탭 → 이 버튼']);
              }}
            >
              현재 구역 위협 6종 소환
            </button>
          </div>
          <p className="hint">보스 스폰 테스트는 누를 때마다 대형 벌목기 ↔ 대형 산불핵 교대 · 관문 경보(70%/35%)·장벽 복구는 관문 타격으로 확인</p>
        </section>

        <section>
          <h4>v4.3 좌석 · 교체 · 내 숲</h4>
          <div className="btn-grid">
            <button
              className="btn btn-sm btn-accent"
              onClick={() => {
                const eng = getActiveEngine();
                if (eng) { eng.debugJoin(); onClose(); }
                else s.pushToast('info', '런 중에만 사용 가능', ['출격 후 시간 숫자 3회 탭 → 이 버튼']);
              }}
            >
              위인 합류 1회 (만석이면 교체 모달)
            </button>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => {
                const eng = getActiveEngine();
                if (eng) { eng.debugShock(); onClose(); }
                else s.pushToast('info', '런 중에만 사용 가능', ['P4 식재 후 출격']);
              }}
            >
              수호목 충격파 즉시
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.selectVehicle('kickboard')}>킥보드(1석) 탑승</button>
          </div>
          <p className="hint">킥보드 1석 + 좌석 1명 상태에서 합류 → 교체 모달 · 풀세팅 숲 지급 후 출격하면 P1~P4 전장 혜택 확인</p>
        </section>

        <section>
          <h4>v4.4 식물 종 · Cell · 고목 성소 · 승급</h4>
          <div className="btn-grid">
            <button className="btn btn-sm btn-accent" onClick={() => s.cheatTree(1)}>T10 고목 1그루 지급</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatFinalBoss()}>현재 체급 최종 관문 보스 격파 처리</button>
            <button
              className="btn btn-sm btn-danger"
              onClick={() => {
                const eng = getActiveEngine();
                if (eng) { eng.debugSanctuary(); onClose(); }
                else s.pushToast('info', '런 중에만 사용 가능', ['체급 1은 구획 3·8에 공용 성소 · 정화 구획에 고목 식재 시 내 성소']);
              }}
            >
              가장 가까운 성소로 이동 + 해충 10체
            </button>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => {
                const eng = getActiveEngine();
                if (eng) { eng.debugSanctuaryFires(); onClose(); }
                else s.pushToast('info', '런 중에만 사용 가능', ['v4.5 성소 불 5개 · 30초 쿨타임 테스트']);
              }}
            >
              v4.5 가까운 성소 불 1개만 남기기
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => { s.cheatItems(1, 5); s.cheatItems(2, 5); s.cheatItems(3, 5); s.pushToast('info', 'P1 선태 T1·T2·T3 각 +5', ['이종 합성 테스트: T1+T2 (45/55) · T1+T3 (20/70/10)']); }}>P1 T1·T2·T3 각 +5</button>
            <button className="btn btn-sm btn-ghost" onClick={() => { s.cheatItems(7, 3); s.cheatItems(8, 3); s.cheatItems(9, 3); }}>P3 T7·T8·T9 각 +3</button>
          </div>
          <p className="hint">
            체급 {s.explore.cls} 승급 조건 · 최종 보스 {s.explore.cleared[s.explore.cls].includes(100) ? '✓' : '✗'} · 고목 {treesInClass(s.cells, s.explore.cls)}/{SCALE_PROMOTION_TREES[s.explore.cls]}그루 · 해금 체급 {s.explore.unlockedCls}
            <br />이종 합성 진화/유지/강등 {s.log.merges.hetero.up}/{s.log.merges.hetero.keep}/{s.log.merges.hetero.down} · 식물 도감 {Object.keys(s.plantDex).length}종 · Cell {Object.keys(s.cells).length}곳
          </p>
        </section>

        <section>
          <h4>재료 · 재화</h4>
          <div className="btn-grid">
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatItems(1, 30)}>P1 선태 T1 +30</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatItems(3, 6)}>P1 선태 T3 +6</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatItems(6, 6)}>P2 양치 T6 +6</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatItems(9, 6)}>P3 종자 T9 +6</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatCatalyst(10)}>Catalyst +10</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatCg(10_000)}>Cg +10,000</button>
            <button className="btn btn-sm btn-ghost" onClick={() => s.cheatGold(10_000)}>Gold +10,000</button>
            <button className="btn btn-sm btn-accent" onClick={() => s.cheatForest()}>테스트용 풀세팅 숲 지급</button>
            <button className="btn btn-sm btn-ghost" onClick={() => { s.resetCooldowns(); s.pushToast('info', '쿨다운 전체 리셋'); }}>쿨다운 리셋</button>
          </div>
        </section>

        <section>
          <h4>테스트 로그</h4>
          <div className="log-mini">
            <div>덱 교체 <b>{s.log.deckSwaps}</b></div>
            <div>머지 성공/대성공/실패 <b>{s.log.merges.success}/{s.log.merges.great}/{s.log.merges.fail}</b></div>
            <div>강등 방어 <b>{s.log.merges.defended}</b></div>
            <div>S-08 런 <b>{s.log.runs.sessions}</b> · 승리 <b>{s.log.runs.victories}</b> · 보스 격파 <b>{s.log.runs.bossKills}</b></div>
            <div>생태 각성 <b>{s.log.runs.awakenings}</b> · 초월 <b>{s.log.runs.transcends}</b> · 단련 <b>{s.log.forges}</b></div>
            <div>구획 정화 <b>{s.log.explore.sectorsCleared}</b> · 관문 보스 <b>{s.log.explore.gateBosses}</b> · 오버타임 <b>{s.log.explore.overtimes}</b> · 오버타임 사망 <b>{s.log.explore.otDeaths}</b></div>
            <div>조각 <b>{s.log.explore.fragments}</b> · 상자 <b>{s.log.explore.chests}</b> · 훅 <b>{s.log.explore.hooks}</b> · 합류 <b>{s.log.explore.joins}</b> · 소탕 <b>{s.log.explore.sweeps}</b></div>
          </div>
          <button className="btn btn-primary btn-block btn-sm" onClick={doExport}>JSON Export (복사 + 다운로드)</button>
        </section>

        <section>
          <h4>저장 데이터</h4>
          <button
            className="btn btn-danger btn-block btn-sm"
            onClick={() => { if (confirm('LocalStorage 저장 데이터를 모두 초기화할까요?')) { s.resetAll(); s.pushToast('warn', '전체 초기화 완료'); } }}
          >
            전체 초기화
          </button>
        </section>
      </aside>
    </div>
  );
}
