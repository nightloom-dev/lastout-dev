import { market } from '../../../../src/market/proxy';

export const GET = async (request: Request, { params }: { params: Promise<{ mint: string }> }) =>
  market.token(request, (await params).mint);
