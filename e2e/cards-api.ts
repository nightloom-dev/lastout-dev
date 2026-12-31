import { fakeCardsApi } from '@lastout/vibed/cards/testing';

// Stands in for the Cards API of Vibed: the card scenarios need no key and move no money.
const { CARDS_API_PORT, WEBHOOK_URL, VIBED_WEBHOOK_SECRET } = process.env;
if (!WEBHOOK_URL || !VIBED_WEBHOOK_SECRET) throw new Error('WEBHOOK_URL and VIBED_WEBHOOK_SECRET are required');
const { url } = await fakeCardsApi({ port: Number(CARDS_API_PORT), webhook: { url: WEBHOOK_URL, secret: VIBED_WEBHOOK_SECRET } });
console.log(`fake Cards API: ${url}`);
