import { trade } from '../../../../src/market/trade';

export const POST = (request: Request) => trade.submit(request);
