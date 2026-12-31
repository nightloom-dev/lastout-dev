import { getScan } from '../../../../src/scanner';
import { route } from '../../../../src/shared/http';

export const GET = route(async (req: Request, { params }: { params: Promise<{ wallet: string }> }) => getScan(req, (await params).wallet));
