import { getCard } from '../../../../src/cards/actions';
import { route } from '../../../../src/shared/http';

export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => getCard(req, (await params).id));
