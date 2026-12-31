import { requestPayout } from '../../../../src/ledger';
import { route } from '../../../../src/shared/http';

export const POST = route(requestPayout);
