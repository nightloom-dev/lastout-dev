import { listCards } from '../../../src/cards/actions';
import { issue } from '../../../src/cards/issue';
import { route } from '../../../src/shared/http';

export const GET = route(listCards);
export const POST = route(issue);
