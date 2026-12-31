import { APP_NAME } from '@lastout/core';
import Link from 'next/link';
import { Counters } from './counters';

const LINKS = [
  ['/', 'Voyages'], ['/launch', 'Launch'], ['/captains', 'Captains'], ['/cards', 'Cards'],
  ['/scan', 'Scanner'], ['/me', 'Earnings'], ['/how', 'How it works'],
] as const;

export function SiteHeader() {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
      <Link href="/" className="text-lg font-semibold">{APP_NAME}</Link>
      <nav aria-label="Main">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {LINKS.map(([href, label]) => <li key={href}><Link href={href} className="hover:text-accent">{label}</Link></li>)}
        </ul>
      </nav>
      <Counters />
    </header>
  );
}
