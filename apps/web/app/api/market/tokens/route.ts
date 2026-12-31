import { market } from '../../../../src/market/proxy';

export const GET = (request: Request) => market.tokens(request);
