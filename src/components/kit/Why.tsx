import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Breakdown } from '../../lib/breakdown';

const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
const WIDTH = 260;

/**
 * Wraps a number so hovering or focusing it shows what it's made of: each term, then the total. The card is
 * fixed to the window (placed from the number's rect), so a card's overflow never clips it.
 */
export function Why({ breakdown, children, className = '', as: Tag = 'span' }: { breakdown: Breakdown | null; children: ReactNode; className?: string; as?: 'span' | 'div' }) {
  const id = useId();
  const ref = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const show = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => ref.current && setRect(ref.current.getBoundingClientRect()), delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setRect(null);
  };
  useEffect(() => {
    if (!rect) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    // The card stays where it was placed: close it rather than let it drift from its number.
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
    };
  }, [rect]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!breakdown) return <Tag className={className}>{children}</Tag>;
  return (
    <Tag
      ref={ref as never}
      className={`why ${className}`}
      tabIndex={0}
      aria-describedby={rect ? id : undefined}
      onMouseEnter={() => show(250)}
      onMouseLeave={hide}
      onFocus={() => show(0)}
      onBlur={hide}
    >
      {children}
      {rect && createPortal(<WhyCard id={id} b={breakdown} rect={rect} />, document.body)}
    </Tag>
  );
}

function WhyCard({ id, b, rect }: { id: string; b: Breakdown; rect: DOMRect }) {
  const rows = 64 + b.terms.length * 24 + (b.note ? 22 : 0);
  const below = rect.bottom + rows + 12 < window.innerHeight;
  const left = Math.max(12, Math.min(rect.left + rect.width / 2 - WIDTH / 2, window.innerWidth - WIDTH - 12));
  const pos = below ? { left, top: rect.bottom + 8 } : { left, bottom: window.innerHeight - rect.top + 8 };
  return (
    <div className="why-card" id={id} role="tooltip" style={{ ...pos, width: WIDTH }}>
      <strong className="why-title">{b.title}</strong>
      <dl className="why-terms">
        {b.terms.map((t, i) => (
          <div key={i}>
            <dt>{t.label}</dt>
            <dd>{i === 0 && b.plain ? String(t.value).replace('-', '−') : signed(t.value)}</dd>
          </div>
        ))}
      </dl>
      <div className="why-total">
        <span>Total</span>
        <b>{b.total}</b>
      </div>
      {b.note && <small className="why-note">{b.note}</small>}
    </div>
  );
}
