import { readVoyage } from '../../../../src/market/voyages';
import { getDb } from '../../../../src/shared/db';
import { route } from '../../../../src/shared/http';

export const GET = route(async (_req, { params }: { params: Promise<{ pda: string }> }) =>
  Response.json(await readVoyage(getDb(), (await params).pda)));
