import { useState } from 'react';
import type { PhaseId } from '../data/game_constants';
import { PHASE_HEX, PHASE_ICON, plantUrl } from '../data/plant_art';
import type { PlantAsset } from '../data/plant_assets';

/** 식물 썸네일 — 둥근 사각 프레임(object-fit: cover) + Phase 색 테두리. 로드 실패 시 Phase 아이콘 */
export function PlantThumb({ asset, phase, size = 40, badge, title }: { asset: PlantAsset | null; phase: PhaseId; size?: number; badge?: string | number; title?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`plant-thumb ph-${phase.toLowerCase()}`} style={{ width: size, height: size, borderColor: PHASE_HEX[phase] }} title={title ?? asset?.name}>
      {asset && !failed
        ? <img src={plantUrl(asset)} alt={asset.name} loading="lazy" draggable={false} onError={() => setFailed(true)} className={asset.cutout ? 'cutout' : ''} />
        : <i style={{ fontSize: size * 0.5 }}>{PHASE_ICON[phase]}</i>}
      {badge !== undefined && <b className="plant-badge">{badge}</b>}
    </span>
  );
}
