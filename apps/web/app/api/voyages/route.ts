import { listVoyages } from '../../../src/market/voyages';
import { getDb } from '../../../src/shared/db';
import { route } from '../../../src/shared/http';

export const GET = route(async () => Response.json(await listVoyages(getDb())));
