import { listCaptains } from '../../../src/account';
import { route } from '../../../src/shared/http';

export const dynamic = 'force-dynamic';
export const GET = route(listCaptains);
