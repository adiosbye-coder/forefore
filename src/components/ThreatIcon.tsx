import type { ThreatId } from '../data/threats';

/** 위협요소 실루엣 (캔버스 렌더와 같은 형태·색) */
export function ThreatIcon({ id, size = 44 }: { id: ThreatId; size?: number }) {
  return (
    <svg className="threat-icon" width={size} height={size} viewBox="-24 -24 48 48" aria-hidden>
      <circle r="23" fill="#F0DFD2" />
      {id === 'pest' && (
        <g>
          {[[-6, -8], [6, 2], [-4, 10]].map(([x, y], i) => (
            <path key={i} d={`M${x + 9} ${y} L${x - 6} ${y - 6} L${x - 3} ${y} L${x - 6} ${y + 6} Z`} fill="#8E5CD9" stroke="#4A2C7A" strokeWidth="1.2" />
          ))}
        </g>
      )}
      {id === 'sludge' && (
        <g>
          <ellipse cx="0" cy="3" rx="15" ry="12" fill="#2F4F3A" />
          <circle cx="-5" cy="-1" r="4.5" fill="#4E7A52" />
          <circle cx="-6" cy="-2" r="1.8" fill="#9ACD8A" />
          <circle cx="11" cy="12" r="3" fill="#2F4F3A" />
        </g>
      )}
      {id === 'spore' && (
        <g>
          <path d={Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 10 : 17; return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; }).join(' ') + 'Z'} fill="#C2561A" />
          <circle r="10" fill="#FF8A2A" />
          <circle cx="-3" cy="-3" r="3" fill="#FFE0B2" />
        </g>
      )}
      {id === 'drone' && (
        <g strokeLinecap="round">
          <path d="M-13 -13 L13 13 M13 -13 L-13 13" stroke="#78909C" strokeWidth="5" />
          <circle r="6" fill="#546E7A" />
          <circle r="2.2" fill="#FF5252" />
          {[[-13, -13], [13, 13], [13, -13], [-13, 13]].map(([x, y], i) => <path key={i} d={`M${x - 6} ${y} L${x + 6} ${y}`} stroke="#ECEFF1" strokeWidth="1.8" />)}
        </g>
      )}
      {id === 'dump' && (
        <g>
          <rect x="-16" y="-11" width="32" height="24" fill="#7D6E63" />
          <rect x="-16" y="-11" width="32" height="5" fill="#9E8E82" />
          <path d="M-8 -11 V13 M0 -11 V13 M8 -11 V13" stroke="#5D4F45" strokeWidth="2" />
          <circle cx="-8" cy="15" r="3" fill="#6B8E4E" />
        </g>
      )}
      {id === 'ember' && (
        <g>
          <circle r="16" fill="rgba(255,90,31,.3)" />
          <path d="M0 -17 L12 0 L0 13 L-12 0 Z" fill="#E8432B" />
          <path d="M0 -8 L6 1 L0 8 L-6 1 Z" fill="#FFC857" />
        </g>
      )}
      {id === 'logger' && (
        <g>
          <rect x="-18" y="6" width="30" height="7" fill="#3E3A36" />
          <rect x="-18" y="-14" width="30" height="6" fill="#3E3A36" />
          <rect x="-16" y="-9" width="26" height="16" fill="#F2A516" />
          <rect x="-11" y="-7" width="10" height="7" fill="#37474F" />
          <circle cx="13" cy="0" r="8" fill="#CFD8DC" stroke="#607D8B" strokeWidth="2" strokeDasharray="3 2" />
        </g>
      )}
      {id === 'firecore' && (
        <g>
          <circle r="20" fill="rgba(255,90,31,.35)" />
          <circle r="15" fill="#FF5A1F" />
          <circle r="9" fill="#FFB347" />
          <circle r="4" fill="#FFF5C2" />
          <circle cx="-5" cy="-3" r="2" fill="#5A1500" />
          <circle cx="5" cy="-3" r="2" fill="#5A1500" />
        </g>
      )}
    </svg>
  );
}
