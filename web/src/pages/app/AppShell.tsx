import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { startTicker, useGame } from '../../game/store';
import { levelOf, liveStreak, questsFor, titleOf, useProgress } from '../../game/progress';
import * as sfx from '../../audio/sfx';
import { Avatar, CardSkel, Skel, ago } from './ui';
import '../../app.css';
import { Glyph } from './Glyph';

const load = {
  home: () => import('./Home'),
  play: () => import('./PlayHub'),
  quests: () => import('./Quests'),
  album: () => import('./Album'),
  league: () => import('./League'),
  market: () => import('./Market'),
  history: () => import('./History'),
  wallet: () => import('./Wallet'),
  fair: () => import('./Fairness'),
  settings: () => import('./Settings'),
};
type Key = keyof typeof load;
const Page = Object.fromEntries(Object.entries(load).map(([k, f]) => [k, lazy(f)])) as unknown as Record<Key, ReturnType<typeof lazy>>;

interface NavItem {
  k: Key;
  to: string;
  label: string;
  icon: ReactNode;
  title: string;
  sub: string;
  tip: string;
}

const I = (d: string) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

export const NAV: NavItem[] = [
  { k: 'home', to: '/app', label: 'Home', icon: I('M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'), title: 'Home', sub: 'Your table, your streak, today’s quests', tip: 'Overview of everything' },
  { k: 'play', to: '/app/play', label: 'Play', icon: I('M4 9h16v11H4zM2 5h20v4H2zM12 5v15M12 5c-2-3-6-3-6 0M12 5c2-3 6-3 6 0'), title: 'Play', sub: 'Live tables on MagicBlock and practice rooms', tip: 'Join a table or practice' },
  { k: 'quests', to: '/app/quests', label: 'Quests', icon: I('M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11'), title: 'Quests & badges', sub: 'Three new quests every day', tip: 'Daily quests for bonus XP' },
  { k: 'album', to: '/app/album', label: 'Album', icon: I('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'), title: 'Sticker album', sub: '8 tokens × 4 rarities. Fill the page.', tip: 'Stickers for every gift you keep' },
  { k: 'league', to: '/app/league', label: 'League', icon: I('M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3'), title: 'Weekly league', sub: 'XP this week against the table regulars', tip: 'This week’s leaderboard' },
  { k: 'market', to: '/app/market', label: 'Market', icon: I('M3 17l6-6 4 4 8-8M15 7h6v6'), title: 'Market', sub: 'What could be in a box, priced live', tip: 'Live token prices' },
  { k: 'history', to: '/app/history', label: 'History', icon: I('M12 8v5l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5'), title: 'History', sub: 'Every table you finished', tip: 'Your past games' },
  { k: 'wallet', to: '/app/wallet', label: 'Wallet', icon: I('M3 7h15a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4 2 4M16 13h2'), title: 'Wallet', sub: 'Gifts you claimed on Solana devnet', tip: 'Tokens you claimed' },
  { k: 'fair', to: '/app/fairness', label: 'Fairness', icon: I('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4'), title: 'Fairness', sub: 'How a box stays sealed, and the proof', tip: 'Check that games are fair' },
  { k: 'settings', to: '/app/settings', label: 'Settings', icon: I('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'), title: 'Settings', sub: 'Name, avatar and sound', tip: 'Name, avatar, sound' },
];

const GROUPS: { label: string; keys: Key[] }[] = [
  { label: 'Game', keys: ['home', 'play', 'quests', 'album', 'league'] },
  { label: 'Data', keys: ['market', 'history', 'wallet', 'fair'] },
];

function PageSkel() {
  return (
    <div className="a-grid">
      <div className="ac span-8" style={{ minHeight: 230 }}>
        <Skel w="30%" h={14} />
        <Skel w="60%" h={34} style={{ marginTop: 16 }} />
        <Skel w="45%" h={14} style={{ marginTop: 14 }} />
      </div>
      <div className="span-4">
        <CardSkel rows={4} h={230} />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="span-4">
          <CardSkel rows={2} h={130} />
        </div>
      ))}
    </div>
  );
}

function useClaimable() {
  const q = useProgress((s) => s.quests);
  return questsFor(q.day).filter((d) => (q.progress[d.id] ?? 0) >= d.target && !q.claimed.includes(d.id)).length;
}

function Palette({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const sound = useProgress((s) => s.sound);
  const items = useMemo(
    () => [
      { label: 'Quick play on chain', hint: 'Action', icon: '⚡', run: () => nav('/play?room=auto') },
      { label: 'Practice with 5 players', hint: 'Action', icon: '🎁', run: () => nav('/play?players=5') },
      { label: 'Practice with 8 players', hint: 'Action', icon: '🎄', run: () => nav('/play?players=8') },
      { label: sound ? 'Mute sound' : 'Turn sound on', hint: 'Action', icon: sound ? '🔇' : '🔊', run: () => useProgress.getState().setSound(!sound) },
      ...NAV.map((n) => ({ label: n.title, hint: 'Go to', icon: '→', run: () => nav(n.to) })),
      { label: 'Landing page', hint: 'Go to', icon: '→', run: () => nav('/') },
    ],
    [nav, sound],
  );
  const list = items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()));
  const go = (i: number) => {
    list[i]?.run();
    onClose();
  };
  return (
    <div className="pal-back" onPointerDown={onClose}>
      <div className="pal" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label="Jump to">
        <input
          autoFocus
          placeholder="Jump to a page or action…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setSel((s) => Math.min(list.length - 1, s + 1));
            if (e.key === 'ArrowUp') setSel((s) => Math.max(0, s - 1));
            if (e.key === 'Enter') go(sel);
            if (e.key === 'Escape') onClose();
          }}
        />
        <ul>
          {list.map((it, i) => (
            <li key={it.label} className={i === sel ? 'on' : ''} onPointerEnter={() => setSel(i)} onClick={() => go(i)}>
              <span className="pal-ic"><Glyph v={it.icon} /></span>
              {it.label}
              <small>{it.hint}</small>
            </li>
          ))}
          {!list.length && <li className="muted">Nothing matches “{q}”</li>}
        </ul>
        <div className="pal-foot">
          <span>↑↓ to move</span>
          <span>↵ to open</span>
          <span>esc to close</span>
        </div>
      </div>
    </div>
  );
}

function Bell() {
  const notes = useProgress((s) => s.notes);
  const seen = useProgress((s) => s.seen);
  const [open, setOpen] = useState(false);
  const unread = notes.filter((n) => n.t > seen).length;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, [open]);
  return (
    <div className="bell" ref={ref}>
      <button
        className="icon-btn"
        data-tip="Notifications"
        aria-label="Notifications"
        onClick={() => {
          setOpen(!open);
          if (!open) useProgress.getState().markSeen();
        }}
      >
        {I('M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0')}
        {unread > 0 && <i className="dot">{unread}</i>}
      </button>
      {open && (
        <div className="drop">
          <b>Notifications</b>
          {notes.length === 0 && <div className="muted small">Level-ups, quests and new stickers show up here.</div>}
          {notes.slice(0, 8).map((n) => (
            <div key={n.id} className="note">
              <span><Glyph v={n.icon} /></span>
              <div>
                {n.text}
                <small>{ago(n.t)}</small>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AppShell() {
  const loc = useLocation();
  const nav = useNavigate();
  const name = useGame((s) => s.name);
  const p = useProgress();
  const lv = levelOf(p.xp);
  const streak = liveStreak(p.streak);
  const claimable = useClaimable();
  const [pal, setPal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const cur = [...NAV].reverse().find((n) => (n.to === '/app' ? loc.pathname === '/app' || loc.pathname === '/app/' : loc.pathname.startsWith(n.to))) ?? NAV[0];

  useEffect(() => startTicker(), []);
  useEffect(() => sfx.setMuted(!p.sound), [p.sound]);
  useEffect(() => {
    // Warm every page in the background so clicks feel instant.
    const id = setTimeout(() => Object.values(load).forEach((f) => void f()), 600);
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPal((v) => !v);
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      clearTimeout(id);
      window.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    setDrawer(false);
    document.querySelector('.a-main')?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [loc.pathname]);

  const link = (n: NavItem) => (
    <NavLink key={n.k} to={n.to} end={n.to === '/app'} className="side-link" title={n.tip} onPointerEnter={() => void load[n.k]()}>
      <span className="side-ic"><Glyph v={n.icon} /></span>
      <span className="side-lab">{n.label}</span>
      {n.k === 'quests' && claimable > 0 && <i className="side-badge">{claimable}</i>}
    </NavLink>
  );

  return (
    <div className={`app${drawer ? ' drawer-open' : ''}`}>
      <aside className="a-side">
        <Link to="/" className="a-logo">
          <span className="a-logo-mark"><Glyph v="🎁" /></span>
          <span>
            Yoink<em>!</em>
          </span>
        </Link>
        {GROUPS.map((g) => (
          <nav key={g.label} className="side-group">
            <span className="side-h">{g.label}</span>
            {g.keys.map((k) => link(NAV.find((n) => n.k === k)!))}
          </nav>
        ))}
        <div className="side-promo">
          <b>Tables are live</b>
          <span>Free devnet seats. Your box is sealed in a TEE until you open it.</span>
          <button className="a-btn red sm" onClick={() => nav('/play?room=auto')}>
            Quick play
          </button>
        </div>
        <nav className="side-group side-bottom">{link(NAV.find((n) => n.k === 'settings')!)}</nav>
        <Link to="/app/settings" className="side-me">
          <Avatar i={p.avatar} size={38} />
          <span>
            <b>{name || 'Guest'}</b>
            <small>
              Lv {lv.level} · {titleOf(lv.level)}
            </small>
            <i className="xpbar">
              <i style={{ width: `${(lv.into / lv.need) * 100}%` }} />
            </i>
          </span>
        </Link>
      </aside>
      <div className="a-scrim" onClick={() => setDrawer(false)} />

      <div className="a-main">
        <header className="a-top">
          <button className="icon-btn burger" aria-label="Menu" onClick={() => setDrawer(true)}>
            {I('M4 6h16M4 12h16M4 18h16')}
          </button>
          <div className="a-title">
            <h1 key={cur.k}>{cur.k === 'home' ? `${greet()}${name ? `, ${name}` : ''}` : cur.title}</h1>
            <p>{cur.k === 'home' ? `${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · ${daysToXmas()}` : cur.sub}</p>
          </div>
          <div className="a-actions">
            <button className="search" onClick={() => setPal(true)} data-tip="Jump anywhere (⌘K)">
              {I('M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3')}
              <span>Search</span>
              <kbd>⌘K</kbd>
            </button>
            <span className={`streak${streak ? ' on' : ''}`} data-tip={streak ? `${streak}-day streak: +${Math.min(streak - 1, 6) * 5}% XP. Play today to keep it.` : 'Play a game to start a streak'}>
              <Glyph v="🔥" /> {streak}
            </span>
            <Bell />
            <button className="a-btn red" onClick={() => nav('/play?room=auto')} data-tip="Drop into the best open table">
              <span className="pulse" /> Quick play
            </button>
          </div>
        </header>

        <main className="a-page" key={loc.pathname}>
          <Suspense fallback={<PageSkel />}>
            <Routes>
              <Route index element={<Page.home />} />
              <Route path="play" element={<Page.play />} />
              <Route path="quests" element={<Page.quests />} />
              <Route path="album" element={<Page.album />} />
              <Route path="league" element={<Page.league />} />
              <Route path="market" element={<Page.market />} />
              <Route path="history" element={<Page.history />} />
              <Route path="wallet" element={<Page.wallet />} />
              <Route path="fairness" element={<Page.fair />} />
              <Route path="settings" element={<Page.settings />} />
              <Route path="*" element={<Page.home />} />
            </Routes>
          </Suspense>
        </main>
      </div>

      <nav className="a-tabs">
        {(['home', 'play', 'quests', 'album', 'league'] as Key[]).map((k) => {
          const n = NAV.find((x) => x.k === k)!;
          return (
            <NavLink key={k} to={n.to} end={n.to === '/app'}>
              {n.icon}
              <span>{n.label}</span>
              {k === 'quests' && claimable > 0 && <i className="side-badge">{claimable}</i>}
            </NavLink>
          );
        })}
      </nav>
      {pal && <Palette onClose={() => setPal(false)} />}
    </div>
  );
}

function greet() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
function daysToXmas() {
  const now = new Date();
  const x = new Date(now.getFullYear(), 11, 25);
  const d = Math.ceil((x.getTime() - now.getTime()) / 864e5);
  return d > 1 ? `${d} days to Christmas` : d === 1 ? 'Christmas is tomorrow' : d === 0 ? 'Merry Christmas' : 'Happy holidays';
}

