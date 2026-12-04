import { useState } from 'react';
import { PROSPECTOR_MAP } from '../engine/deckModifiers';

/** 위인 포트레이트 — 이미지 로드 실패 시 이니셜 + 배경색 SVG 폴백 */
export function Portrait({ id, size = 40, className = '' }: { id: string; size?: number; className?: string }) {
  const p = PROSPECTOR_MAP[id];
  const [failed, setFailed] = useState(false);
  if (!p) return null;
  const initials = p.name_en.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const src = `${import.meta.env.BASE_URL}assets/portraits/${encodeURIComponent(p.portrait)}`;
  return (
    <div className={`portrait ${className}`} style={{ width: size, height: size, background: p.color }}>
      {!failed ? (
        <img src={src} alt={p.name_ko} draggable={false} onError={() => setFailed(true)} />
      ) : (
        <svg viewBox="0 0 40 40" width="100%" height="100%" aria-label={p.name_ko}>
          <rect width="40" height="40" fill={p.color} />
          <text x="20" y="25" textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff" fontFamily="inherit">{initials}</text>
        </svg>
      )}
    </div>
  );
}
