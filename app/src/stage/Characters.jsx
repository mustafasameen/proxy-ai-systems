import { Person } from '../story/Avatars.jsx';

export { Person };

// PROXY: a blue disc with a thin inner ring and two eyes. While scoring, a ring of ticks turns around it.
export function ProxyFace({ size = 88, scoring = false, gaze = 0 }) {
  return (
    <span className="px-face" style={{ width: size + 24, height: size + 24 }}>
      <svg width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
        <circle cx="36" cy="36" r="36" className="px-disc" />
        <circle cx="36" cy="36" r="29" fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="1.5" />
        <g className="px-eyes" style={{ transform: `translateX(${gaze * 3}px)` }}>
          <circle cx="27" cy="33" r="4" fill="#fff" />
          <circle cx="45" cy="33" r="4" fill="#fff" />
        </g>
      </svg>
      {scoring ? (
        <svg className="px-ring" width={size + 24} height={size + 24} viewBox="0 0 100 100" aria-hidden="true">
          {Array.from({ length: 48 }, (_, i) => {
            const a = ((i * 360) / 48 - 90) * (Math.PI / 180);
            const on = i % 3 === 0;
            return <line key={i} x1={50 + 41 * Math.cos(a)} y1={50 + 41 * Math.sin(a)} x2={50 + 48 * Math.cos(a)} y2={50 + 48 * Math.sin(a)} className={on ? 'tk-on' : 'tk-off'} />;
          })}
        </svg>
      ) : null}
    </span>
  );
}
