import { market } from '../../../../src/market/proxy';

export const GET = (request: Request) => market.search(request);
