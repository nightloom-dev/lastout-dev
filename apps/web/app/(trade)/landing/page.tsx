import type { Metadata } from 'next';
import { Landing } from '../../../src/voyage/landing/landing';

/** A place to look at the page before it becomes the front door. Nothing links here. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function LandingPage() {
  return <Landing />;
}
