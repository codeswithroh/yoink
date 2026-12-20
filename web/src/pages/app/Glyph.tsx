// Maps the emoji used as data (quests, badges, menu items) to line icons, so the dashboard reads as one system.
import { Armchair, Bell, Check, Coins, Copy, Crown, Dices, DollarSign, Eye, Flame, Gamepad2, Gem, Gift, Hand, History, Link2, Lock, Medal, Package, PackageOpen, Repeat, Shield, ShieldCheck, Snowflake, Sparkles, Timer, TreePine, Trophy, Users, Volume2, VolumeX, Zap, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

const MAP: Record<string, LucideIcon | [LucideIcon, string]> = {
  '🔥': [Flame, '#ff7a1a'], '🔒': Lock, '🎁': Gift, '⏱': Timer, '👥': Users, '👀': Eye, '✓': Check, '✅': ShieldCheck,
  '🥇': [Medal, '#f4c25b'], '🥈': [Medal, '#b8c2cc'], '🥉': [Medal, '#cd8a52'], '🎄': TreePine, '🏆': [Trophy, '#f4c25b'],
  '💎': Gem, '🫳': Hand, '🕰': History, '🎲': Dices, '🪑': Armchair, '📦': Package, '😤': Repeat, '🔔': [Bell, '#ffc145'], '⚡': Zap,
  '🔇': VolumeX, '🔊': Volume2, '🧦': PackageOpen, '⛓': Link2, '🎮': Gamepad2, '💰': Coins, '🐶': Dices, '🛡': Shield,
  '👑': [Crown, '#f4c25b'], '🪵': Flame, '💵': DollarSign, '⧉': Copy, '💥': [Sparkles, '#ffb020'], '🧊': [Snowflake, '#7cc7ff'], '🪙': Coins,
};

export function Glyph({ v, size = '1.1em' }: { v: ReactNode; size?: number | string }) {
  if (typeof v !== 'string') return <>{v}</>;
  const m = MAP[v.replace(/\uFE0F/g, '')];
  if (!m) return <>{v}</>;
  const [Icon, color] = Array.isArray(m) ? m : [m, undefined];
  return <Icon size={size} strokeWidth={2} color={color} style={{ verticalAlign: '-0.15em', flex: 'none' }} aria-hidden />;
}
