import { sql } from 'drizzle-orm';
import {
  bigint, boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

// Money: bigint in micro-USDC. Tokens: base units in numeric(20,0), a string in TypeScript.
// Card numbers, CVV, one-time codes and wallet links have no column here and never get one.
const micro = (name: string) => bigint(name, { mode: 'bigint' });
const tokens = (name: string) => numeric(name, { precision: 20, scale: 0 });
const at = (name: string) => timestamp(name, { withTimezone: true });

export const voyageMode = pgEnum('voyage_mode', ['blitz', 'conviction']);
export const voyageEventType = pgEnum('voyage_event_type', ['voyage_opened', 'stake_added', 'horn', 'captain_exited']);
export const tradeSide = pgEnum('trade_side', ['buy', 'sell']);
export const tradeRole = pgEnum('trade_role', ['captain', 'passenger']);
export const tradeStatus = pgEnum('trade_status', ['pending', 'confirmed', 'failed']);
export const ledgerKind = pgEnum('ledger_kind', ['fee_share', 'payout', 'payout_reversal']);
export const payoutStatus = pgEnum('payout_status', ['created', 'processing', 'completed', 'failed', 'no_funds']);
export const cardMode = pgEnum('card_mode', ['live', 'sandbox']);
export const cardType = pgEnum('card_type', ['standard', 'online']);
export const scanStatus = pgEnum('scan_status', ['pending', 'done', 'failed']);

export const users = pgTable('users', {
  wallet: text().primaryKey(),
  handle: text().unique(),
  tgChatId: bigint('tg_chat_id', { mode: 'bigint' }),
  liveCardAllowed: boolean('live_card_allowed').notNull().default(false),
  isGenesis: boolean('is_genesis').notNull().default(false),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const authNonces = pgTable('auth_nonces', {
  nonce: text().primaryKey(),
  wallet: text().notNull(),
  purpose: text().notNull(),
  expiresAt: at('expires_at').notNull(),
  usedAt: at('used_at'),
});

export const voyages = pgTable('voyages', {
  pda: text().primaryKey(),
  voyageId: numeric('voyage_id', { precision: 20, scale: 0 }).notNull(),
  captain: text().notNull(),
  mint: text().notNull(),
  mode: voyageMode().notNull(),
  initialAmount: tokens('initial_amount').notNull(),
  totalStaked: tokens('total_staked').notNull(),
  headstartSecs: integer('headstart_secs').notNull(),
  createdAt: at('created_at').notNull(),
  maxExpiryAt: at('max_expiry_at').notNull(),
  hornAt: at('horn_at'),
  autoHornAt: at('auto_horn_at').notNull(),
  closedAt: at('closed_at'),
  /** USDC for one whole token, a decimal string. */
  entryPrice: numeric('entry_price'),
  impactBps: integer('impact_bps'),
  boardingOpen: boolean('boarding_open').notNull().default(true),
}, (t) => [index('voyages_captain').on(t.captain)]);

export const voyageEvents = pgTable('voyage_events', {
  /** The transaction, or `auto:<pda>` for the auto-horn: it has no transaction. */
  signature: text().notNull(),
  ixIndex: integer('ix_index').notNull(),
  pda: text().notNull(),
  type: voyageEventType().notNull(),
  data: jsonb().notNull(),
  blockTime: at('block_time').notNull(),
}, (t) => [primaryKey({ columns: [t.signature, t.ixIndex] }), index('voyage_events_pda').on(t.pda)]);

export const tradeIntents = pgTable('trade_intents', {
  fingerprint: text().primaryKey(),
  pda: text().notNull(),
  wallet: text().notNull(),
  side: tradeSide().notNull(),
  role: tradeRole().notNull(),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const trades = pgTable('trades', {
  signature: text().primaryKey(),
  // Not a foreign key: the captain's purchase is sent before the voyage exists.
  pda: text().notNull(),
  wallet: text().notNull(),
  role: tradeRole().notNull(),
  side: tradeSide().notNull(),
  status: tradeStatus().notNull().default('pending'),
  // Filled in from the chain only.
  tokenAmount: tokens('token_amount'),
  usdcAmount: micro('usdc_amount'),
  partnerFee: micro('partner_fee'),
  blockTime: at('block_time'),
}, (t) => [
  index('trades_pda').on(t.pda),
  index('trades_pending').on(t.status).where(sql`${t.status} = 'pending'`),
]);

export const ledger = pgTable('ledger', {
  id: bigint({ mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  wallet: text().notNull(),
  /** Signed: a payout is negative. The balance is the sum. */
  amount: micro('amount').notNull(),
  kind: ledgerKind().notNull(),
  /** The trade signature for `fee_share`, the payout id for the other kinds. */
  ref: text().notNull(),
}, (t) => [
  unique('ledger_kind_ref').on(t.kind, t.ref),
  index('ledger_wallet').on(t.wallet),
  check('ledger_sign', sql`(${t.kind} = 'payout') = (${t.amount} < 0)`),
]);

export const payouts = pgTable('payouts', {
  /** Random, not a counter: it is the idempotency key at Vibed and must not repeat after a database reset. */
  id: uuid().primaryKey().defaultRandom(),
  wallet: text().notNull(),
  cardId: text('card_id').notNull(),
  amount: micro('amount').notNull(),
  status: payoutStatus().notNull().default('created'),
  createdAt: at('created_at').notNull().defaultNow(),
}, (t) => [index('payouts_wallet').on(t.wallet)]);

export const cards = pgTable('cards', {
  id: text().primaryKey(),
  /** A wallet, or `guest:<uuid>` in the sandbox. */
  owner: text().notNull(),
  mode: cardMode().notNull(),
  type: cardType().notNull(),
  status: text().notNull(),
  activationPending: boolean('activation_pending').notNull().default(false),
  last4: text(),
}, (t) => [
  index('cards_owner').on(t.owner),
  // A live card costs us money: the database itself allows one per wallet. A failed card is refunded and does not count.
  uniqueIndex('cards_one_live').on(t.owner).where(sql`${t.mode} = 'live' and ${t.status} <> 'failed'`),
]);

/** No column for the body on purpose: it can hold a one-time code. */
export const webhookEvents = pgTable('webhook_events', {
  id: text().primaryKey(),
  type: text().notNull(),
  cardId: text('card_id'),
  receivedAt: at('received_at').notNull().defaultNow(),
  handledAt: at('handled_at'),
});

export const follows = pgTable('follows', {
  pda: text().notNull(),
  chatId: bigint('chat_id', { mode: 'bigint' }).notNull(),
}, (t) => [primaryKey({ columns: [t.pda, t.chatId] })]);

/** Alarms that Telegram has accepted: a restarted worker does not send them again. */
export const alarms = pgTable('alarms', {
  pda: text().notNull(),
  chatId: bigint('chat_id', { mode: 'bigint' }).notNull(),
  sentAt: at('sent_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.pda, t.chatId] })]);

export const scans = pgTable('scans', {
  wallet: text().primaryKey(),
  status: scanStatus().notNull(),
  result: jsonb(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});
