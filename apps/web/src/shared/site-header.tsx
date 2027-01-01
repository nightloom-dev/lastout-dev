'use client';

import { usePathname } from 'next/navigation';
import { Counters } from './counters';
import { Header } from './dazzle/ui/Header';

/** Address, name and the first part of the addresses that belong to the page. */
const LINKS = [
  ['/', 'Voyages', ['', 'v']], ['/ships', 'Ships', ['ships']], ['/launch', 'Launch', ['launch']], ['/captains', 'Captains', ['captains', 'c']],
  ['/cards', 'Cards', ['cards']], ['/scan', 'Scanner', ['scan']], ['/me', 'Earnings', ['me']], ['/how', 'How it works', ['how']],
] as const;

export function linksFor(path: string) {
  const part = path.split('/')[1] ?? '';
  return LINKS.map(([to, name, parts]) => ({ to, name, current: parts.some((p) => p === part) }));
}

export function SiteHeader() {
  return <Header links={linksFor(usePathname())}><Counters /></Header>;
}
