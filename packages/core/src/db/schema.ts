import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

// Money is an integer number of micro-USDC, token amounts are base units, times carry a time zone.
const microUsdc = (name: string) => bigint(name, { mode: 'bigint' });
const tokenUnits = (name: string) => numeric(name, { precision: 20, scale: 0, mode: 'bigint' });
const time = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => time('created_at').notNull().defaultNow();

export const users = pgTable('users', {
  wallet: text('wallet').primaryKey(),
  handle: text('handle').unique(),
  tgChatId: bigint('tg_chat_id', { mode: 'bigint' }),
  liveCardAllowed: boolean('live_card_allowed').notNull().default(false),
  isGenesis: boolean('is_genesis').notNull().default(false),
  createdAt: createdAt(),
});

export const authNonces = pgTable('auth_nonces', {
  nonce: text('nonce').primaryKey(),
  wallet: text('wallet').notNull(),
  purpose: text('purpose', { enum: ['login', 'card_details'] }).notNull(),
  expiresAt: time('expires_at').notNull(),
  usedAt: time('used_at'),
});

/** There is no status column: it depends on the clock, see `voyagePhase`. */
export const voyages = pgTable(
  'voyages',
  {
    pda: text('pda').primaryKey(),
    voyageId: tokenUnits('voyage_id').notNull(),
    captain: text('captain').notNull(),
    mint: text('mint').notNull(),
    mode: text('mode', { enum: ['blitz', 'conviction'] }).notNull(),
    initialAmount: tokenUnits('initial_amount').notNull(),
    totalStaked: tokenUnits('total_staked').notNull(),
    headstartSecs: integer('headstart_secs').notNull(),
    createdAt: time('created_at').notNull(),
    maxExpiryAt: time('max_expiry_at').notNull(),
    hornAt: time('horn_at'),
    autoHornAt: time('auto_horn_at').notNull(),
    closedAt: time('closed_at'),
    /** USDC for one whole token at the captain's purchase. */
    entryPrice: numeric('entry_price'),
    impactBps: integer('impact_bps'),
    boardingOpen: boolean('boarding_open').notNull().default(true),
  },
  (t) => [index('voyages_captain_idx').on(t.captain), index('voyages_open_idx').on(t.autoHornAt).where(sql`closed_at is null`)],
);

export const voyageEvents = pgTable(
  'voyage_events',
  {
    signature: text('signature').notNull(),
    ixIndex: integer('ix_index').notNull(),
    pda: text('pda').notNull(),
    type: text('type', { enum: ['voyage_opened', 'stake_added', 'horn', 'captain_exited'] }).notNull(),
    data: jsonb('data').notNull(),
    blockTime: time('block_time').notNull(),
  },
  (t) => [primaryKey({ columns: [t.signature, t.ixIndex] }), index('voyage_events_pda_idx').on(t.pda, t.blockTime)],
);

/** What the server built for signing. The voyage may not exist yet: the captain buys before the lock. */
export const tradeIntents = pgTable('trade_intents', {
  fingerprint: text('fingerprint').primaryKey(),
  pda: text('pda').notNull(),
  wallet: text('wallet').notNull(),
  side: text('side', { enum: ['buy', 'sell'] }).notNull(),
  role: text('role', { enum: ['captain', 'passenger'] }).notNull(),
  createdAt: createdAt(),
});

/** Amounts stay empty until the transaction is read from the chain. */
export const trades = pgTable(
  'trades',
  {
    signature: text('signature').primaryKey(),
    pda: text('pda').notNull(),
    wallet: text('wallet').notNull(),
    role: text('role', { enum: ['captain', 'passenger'] }).notNull(),
    side: text('side', { enum: ['buy', 'sell'] }).notNull(),
    status: text('status', { enum: ['pending', 'confirmed', 'failed'] }).notNull().default('pending'),
    tokenAmount: tokenUnits('token_amount'),
    usdcAmount: microUsdc('usdc_amount'),
    partnerFee: microUsdc('partner_fee'),
    blockTime: time('block_time'),
  },
  (t) => [index('trades_pda_idx').on(t.pda, t.blockTime), index('trades_pending_idx').on(t.signature).where(sql`status = 'pending'`)],
);

/** Append-only. The balance of a wallet is the sum of its rows. */
export const ledger = pgTable(
  'ledger',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    wallet: text('wallet').notNull(),
    amount: microUsdc('amount').notNull(),
    kind: text('kind', { enum: ['fee_share', 'payout', 'payout_reversal'] }).notNull(),
    /** The trade signature for a share, the payout id for the rest. */
    ref: text('ref').notNull(),
  },
  (t) => [
    unique('ledger_kind_ref_unique').on(t.kind, t.ref),
    index('ledger_wallet_idx').on(t.wallet),
    check('ledger_amount_sign', sql`(kind = 'payout') = (amount < 0)`),
  ],
);

export const payouts = pgTable(
  'payouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    wallet: text('wallet').notNull(),
    cardId: text('card_id').notNull(),
    amount: microUsdc('amount').notNull(),
    status: text('status', { enum: ['created', 'processing', 'completed', 'failed', 'no_funds'] }).notNull().default('created'),
    createdAt: createdAt(),
  },
  (t) => [index('payouts_wallet_idx').on(t.wallet), check('payouts_amount_positive', sql`amount > 0`)],
);

/** Never add card numbers, security codes, one-time codes or wallet links here. */
export const cards = pgTable(
  'cards',
  {
    id: text('id').primaryKey(),
    owner: text('owner').notNull(),
    mode: text('mode', { enum: ['live', 'sandbox'] }).notNull(),
    type: text('type', { enum: ['standard', 'online'] }).notNull(),
    status: text('status').notNull(),
    activationPending: boolean('activation_pending').notNull().default(false),
    last4: text('last4'),
  },
  (t) => [index('cards_owner_idx').on(t.owner)],
);

/** The body of an event is not stored on purpose: it may carry card data. */
export const webhookEvents = pgTable('webhook_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  cardId: text('card_id'),
  receivedAt: time('received_at').notNull().defaultNow(),
  handledAt: time('handled_at'),
});

export const follows = pgTable(
  'follows',
  { pda: text('pda').notNull(), chatId: bigint('chat_id', { mode: 'bigint' }).notNull() },
  (t) => [primaryKey({ columns: [t.pda, t.chatId] })],
);

export const scans = pgTable('scans', {
  wallet: text('wallet').primaryKey(),
  status: text('status', { enum: ['running', 'done', 'failed'] }).notNull(),
  result: jsonb('result'),
  updatedAt: time('updated_at').notNull().defaultNow(),
});
