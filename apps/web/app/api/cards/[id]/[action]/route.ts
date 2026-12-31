import { cardAction } from '../../../../../src/cards/actions';
import { route } from '../../../../../src/shared/http';

const handler = route(async (req, { params }: { params: Promise<{ id: string; action: string }> }) => {
  const { id, action } = await params;
  return cardAction(req, id, action);
});
export { handler as GET, handler as POST };
