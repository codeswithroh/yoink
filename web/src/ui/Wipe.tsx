import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, type LinkProps } from 'react-router-dom';

/**
 * Page transitions: a red circle grows from where you clicked, the route changes under it,
 * then the circle opens back up on the new page.
 */
type Go = (to: string, from?: { x: number; y: number }) => void;
const WipeCtx = createContext<Go>(() => {});

const COVER_MS = 520;
const REVEAL_MS = 560;

export function WipeProvider({ children }: { children: ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const [state, setState] = useState<{ phase: 'idle' | 'cover' | 'reveal'; x: number; y: number }>({ phase: 'idle', x: 0, y: 0 });
  const pending = useRef<string | null>(null);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const go = useCallback<Go>(
    (to, from) => {
      if (reduce || state.phase !== 'idle') return nav(to);
      const x = from?.x ?? innerWidth / 2;
      const y = from?.y ?? innerHeight / 2;
      pending.current = to;
      setState({ phase: 'cover', x, y });
      setTimeout(() => {
        nav(to);
        window.scrollTo(0, 0);
      }, COVER_MS);
    },
    [nav, reduce, state.phase],
  );

  // Once the new route has rendered under the cover, open it back up.
  useEffect(() => {
    if (state.phase !== 'cover' || !pending.current) return;
    if (loc.pathname + loc.search !== pending.current && !pending.current.startsWith(loc.pathname)) return;
    pending.current = null;
    const id = setTimeout(() => setState((s) => ({ ...s, phase: 'reveal' })), 60);
    return () => clearTimeout(id);
  }, [loc, state.phase]);

  useEffect(() => {
    if (state.phase !== 'reveal') return;
    const id = setTimeout(() => setState((s) => ({ ...s, phase: 'idle' })), REVEAL_MS);
    return () => clearTimeout(id);
  }, [state.phase]);

  return (
    <WipeCtx.Provider value={go}>
      {children}
      {state.phase !== 'idle' && (
        <div className={`wipe wipe-${state.phase}`} style={{ '--wx': `${state.x}px`, '--wy': `${state.y}px` } as React.CSSProperties} aria-hidden>
          <div className="wipe-gift">🎁</div>
        </div>
      )}
    </WipeCtx.Provider>
  );
}

export const useWipe = () => useContext(WipeCtx);

/** A Link that navigates through the wipe. Modifier clicks still open a new tab. */
export function WipeLink({ to, onClick, ...rest }: LinkProps & { to: string }) {
  const go = useWipe();
  return (
    <Link
      to={to}
      {...rest}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(to, { x: e.clientX, y: e.clientY });
      }}
    />
  );
}
