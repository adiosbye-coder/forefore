import { useEffect } from 'react';
import { PROSPECTOR_MAP } from '../engine/deckModifiers';
import { useGameStore } from '../store/useGameStore';
import { Portrait } from './Portrait';

/** 위인 발동 컷인 — 0.25s 슬라이드인 + 어록 */
export function PortraitCutin() {
  const cutin = useGameStore((s) => s.cutin);
  const clear = useGameStore((s) => s.clearCutin);
  useEffect(() => {
    if (!cutin) return;
    const id = window.setTimeout(clear, 1600);
    return () => window.clearTimeout(id);
  }, [cutin, clear]);
  if (!cutin) return null;
  const p = PROSPECTOR_MAP[cutin.id];
  if (!p) return null;
  return (
    <div className="cutin-layer" key={cutin.key} onClick={clear}>
      <div className="cutin-band" style={{ ['--cutin-color' as string]: p.color }}>
        <Portrait id={p.id} size={92} className="cutin-portrait" />
        <div className="cutin-text">
          <div className="cutin-caption">{cutin.caption ?? '위인 발동'}</div>
          <div className="cutin-name">{p.name_ko}</div>
          <div className="cutin-quote">“{p.quote_ko}”</div>
        </div>
      </div>
    </div>
  );
}
