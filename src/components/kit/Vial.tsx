import { useEffect, useRef, useState, type CSSProperties } from 'react';

/** Hit points as an ember bar, cut every five points, deeper when low; temporary HP runs on in blue. Shakes on damage. */
export function Vial({ value, max, temp = 0, label = 'Hit points' }: { value: number; max: number; temp?: number; label?: string }) {
  const last = useRef(value);
  const [hit, setHit] = useState(false);
  useEffect(() => {
    if (value < last.current) {
      setHit(true);
      const t = setTimeout(() => setHit(false), 500);
      last.current = value;
      return () => clearTimeout(t);
    }
    last.current = value;
  }, [value]);
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const tempPct = max > 0 ? Math.min(100 - pct, (temp / max) * 100) : 0;
  const band = pct > 60 ? 'high' : pct > 30 ? 'mid' : 'low';
  return (
    <div
      className={`k-vial ${hit ? 'hit' : ''}`}
      style={{ '--seg': max > 0 ? `${(5 / max) * 100}%` : '100%' } as CSSProperties}
      role="img"
      aria-label={`${label} ${value} of ${max}${temp ? `, ${temp} temporary` : ''}`}
    >
      <span className={`k-liquid ${band}`} style={{ width: `${pct}%` }} />
      {tempPct > 0 && <span className="k-temp" style={{ left: `${pct}%`, width: `${tempPct}%` }} />}
    </div>
  );
}
