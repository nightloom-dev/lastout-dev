import { VoyageScreen } from '../../../../src/voyage/voyage-screen';

export default async function VoyagePage({ params }: { params: Promise<{ pda: string }> }) {
  return <VoyageScreen pda={(await params).pda} />;
}
