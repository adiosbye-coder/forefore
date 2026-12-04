import { MAX_TIER, tierPhase } from '../data/game_constants';
import { TIER_SPECIES, tierLabel } from '../data/species';
import type { MergeResult } from '../store/useGameStore';
import { PlantThumb } from './PlantThumb';

/** 머지 결과 모달 — 대성공(황금 폭발) / 일반 / 실패(강등 또는 #합성 공명 방어) / v4.4 이종 합성(진화·유지·강등) + 결과 종 */
export function MMergeResult({ result, onClose }: { result: MergeResult; onClose: () => void }) {
  const { kind, inputTier, resultTier, resultPremium, defended, hetero, species, newSpecies } = result;
  const out = tierLabel(resultTier);
  const asset = (species && TIER_SPECIES[resultTier]?.find((a) => a.name === species)) || TIER_SPECIES[resultTier]?.[0] || null;

  let title = '';
  let body = '';
  let cls: string = kind;
  if (hetero) {
    const inp = `${tierLabel(hetero.lo)} + T${hetero.hi}`;
    if (hetero.kind === 'up') { title = '이종 합성 · 진화!'; body = `${inp} → ${out}`; cls = 'success'; }
    else if (hetero.kind === 'keep') { title = '이종 합성 · 유지'; body = `${inp} → ${out} (T${hetero.lo} 소모)`; cls = 'keep'; }
    else { title = '이종 합성 · 강등'; body = `${inp} → ${out} 1개`; cls = 'fail'; }
  } else if (kind === 'great') {
    title = resultPremium ? '✦ PREMIUM 돌연변이!' : '대성공! 2-Tier 점프';
    body = `${tierLabel(inputTier)} ×2 → ${out}${resultPremium ? ' ✦' : ''}`;
  } else if (kind === 'success') {
    title = '합성 성공';
    body = `${tierLabel(inputTier)} ×2 → ${out}`;
  } else if (defended) {
    title = '유전 촉매 공명 · 강등 방어';
    body = `실패했지만 T${inputTier} 1개를 지켜냈습니다`;
  } else {
    title = '합성 실패 · 강등';
    body = `${tierLabel(inputTier)} ×2 → ${out} 1개`;
  }
  const down = cls === 'fail' && !defended;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal merge-result mr-${cls} ${defended ? 'mr-defended' : ''} ${resultTier >= MAX_TIER && !down ? 'p4-glow' : ''}`} onClick={(e) => e.stopPropagation()}>
        {kind === 'great' && !hetero && <div className="burst" aria-hidden />}
        <div className={`mr-tile ${down ? 'down' : ''}`}>
          <PlantThumb asset={asset} phase={tierPhase(resultTier)} size={56} />
          <span className="mr-tier">T{resultTier}</span>
          {resultPremium && <span className="mr-prem">✦</span>}
          {defended && <span className="mr-shield">🛡</span>}
        </div>
        <div className="modal-title">{title}</div>
        <div className="mr-body">{body}</div>
        {species && (
          <div className={`mr-species ${newSpecies ? 'new' : ''}`}>
            {newSpecies ? '📗 식물 도감 신규 등록 · ' : '📗 '}<b>{species}</b> <small>({tierLabel(resultTier)})</small>
          </div>
        )}
        {result.catalystUsed && <div className="mr-note">Catalyst 1개 소모</div>}
        {resultTier >= MAX_TIER && !down && (
          <div className="mr-planted">
            ✦ 고목 획득 — 인벤토리 보관 중에는 전투력 0 · <b>월드 › 탐험 맵</b> 정화 구획에 심으면 고목 성소 + CFR 급상승
          </div>
        )}
        <button className="btn btn-primary btn-block" onClick={onClose}>확인</button>
      </div>
    </div>
  );
}
