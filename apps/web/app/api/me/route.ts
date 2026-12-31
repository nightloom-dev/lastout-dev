import { me, updateMe } from '../../../src/account';
import { route } from '../../../src/shared/http';

export const GET = route(me);
export const PUT = route(updateMe);
