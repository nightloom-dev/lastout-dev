import { createPayment } from '../../../../src/cards/payment';
import { route } from '../../../../src/shared/http';

export const POST = route(createPayment);
