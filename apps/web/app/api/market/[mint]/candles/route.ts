import { market } from '../../../../../src/market/proxy';

export const GET = async (request: Request, { params }: { params: Promise<{ mint: string }> }) =>
  market.candles(request, (await params).mint);
