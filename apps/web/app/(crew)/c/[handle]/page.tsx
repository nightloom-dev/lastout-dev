import { CaptainScreen } from '../../../../src/account/captains-screen';

export const metadata = { title: 'Captain' };

/** Links look like `/c/@ahab`; the sign is not a part of the name. */
export default async function CaptainPage({ params }: { params: Promise<{ handle: string }> }) {
  return <CaptainScreen handle={decodeURIComponent((await params).handle).replace(/^@/, '')} />;
}
