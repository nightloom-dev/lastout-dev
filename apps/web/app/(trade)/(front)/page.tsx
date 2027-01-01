import { HEADSTART_SECS } from '@lastout/core';
import type { Metadata, Viewport } from 'next';
import { Landing } from '../../../src/voyage/landing/landing';

const site = process.env.NEXT_PUBLIC_SITE_URL;
const title = 'Copy a trader who can’t sell before you.';
const description = `Their coins are locked on Solana. When they want out, a horn sounds and you get at least ${HEADSTART_SECS.min} seconds to sell first.`;

/**
 * The folder is a group of its own so that the picture for links next to this file stays with this page and not with the whole site.
 * Its full address starts with the address of the site.
 */
export const metadata: Metadata = {
  title: 'LastOut. The captain leaves last.',
  description: `${title} ${description}`,
  metadataBase: site ? new URL(site) : undefined,
  openGraph: { type: 'website', siteName: 'LastOut', title, description },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: '#b9c7c9' };

export default async function FrontPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { from } = await searchParams;
  return <Landing now={Date.now()} fromList={from === 'list'} />;
}
