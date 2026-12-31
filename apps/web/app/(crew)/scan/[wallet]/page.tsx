import { ScanScreen } from '../../../../src/scanner/scan-screen';

export const metadata = { title: 'Who Rugged You?' };

export default async function ScanResultPage({ params }: { params: Promise<{ wallet: string }> }) {
  return <ScanScreen wallet={(await params).wallet} />;
}
