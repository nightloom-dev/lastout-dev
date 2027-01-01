'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { SiteHeader } from './site-header';

/**
 * First parts of the addresses whose screens stand in the Dazzle frame. The frame brings its own header, wallet and `<main>`.
 * Each goes under the line of its own screen, so that branches moving different screens do not meet.
 */
const FRAMED: readonly string[] = [
  // /
  '',
  // /landing
  'landing',
  // /ships
  'ships',
  // /how
  'how',
  // /launch
  'launch',
  // /v
  'v',
  // /cards
  'cards',
  // /captains
  'captains',
  // /c
  'c',
  // /me
  'me',
  // /scan
  'scan',
];

export const isFramed = (path: string, framed = FRAMED) => framed.includes(path.split('/')[1] ?? '');

/** The header over every screen that has no frame yet. */
export function PlainHeader() {
  return isFramed(usePathname()) ? null : <SiteHeader />;
}

/** Keeps a screen that has no frame yet in a column of its usual width. A screen with a frame gets the whole window. */
export function PlainPage({ className, menu, children }: { className: string; menu?: ReactNode; children: ReactNode }) {
  if (isFramed(usePathname())) return children;
  return <>{menu}<main className={`mx-auto px-4 ${className}`}>{children}</main></>;
}
