import { getCaptain } from '../../../../src/account';
import { route } from '../../../../src/shared/http';

export const GET = route(async (req: Request, { params }: { params: Promise<{ handle: string }> }) => getCaptain(req, (await params).handle));
