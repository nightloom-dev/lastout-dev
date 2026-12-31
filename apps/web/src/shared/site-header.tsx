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
      <Link href="/" className="inline-flex min-h-11 min-w-11 items-center text-lg font-semibold">{APP_NAME}</Link>
      <nav aria-label="Main">
        <ul className="flex flex-wrap gap-x-4">
          {LINKS.map(([href, label]) => <li key={href}><Link href={href} className="inline-flex min-h-11 min-w-11 items-center hover:text-accent">{label}</Link></li>)}
        </ul>
      </nav>
      <Counters />
    </header>
  );
}
