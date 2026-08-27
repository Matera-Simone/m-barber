import { CalendarPlus, LayoutDashboard, User, type LucideIcon } from 'lucide-react';

export interface AccountNavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
}

// Unica fonte per le voci di navigazione dell'area cliente, usata dalla
// bottom nav (AccountBottomNav) — un solo posto dove aggiungere una voce
// futura, invece di duplicarla.
export const ACCOUNT_NAV_ITEMS: AccountNavItem[] = [
  { href: '/account', label: 'Home', Icon: LayoutDashboard },
  { href: '/account/prenota', label: 'Prenota', Icon: CalendarPlus },
  { href: '/account/profilo', label: 'Profilo', Icon: User },
];
