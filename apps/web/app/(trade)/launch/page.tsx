import { LaunchScreen } from '../../../src/voyage/launch-screen';

export default async function LaunchPage({ searchParams }: { searchParams: Promise<{ mint?: string | string[] }> }) {
  const { mint } = await searchParams;
  return <LaunchScreen mint={typeof mint === 'string' ? mint : undefined} />;
}
