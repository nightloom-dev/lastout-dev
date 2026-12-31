import { startScan } from '../../../src/scanner';
import { route } from '../../../src/shared/http';

export const POST = route(startScan);
