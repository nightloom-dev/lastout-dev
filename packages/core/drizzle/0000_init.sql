CREATE TABLE "auth_nonces" (
	"nonce" text PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"mode" text NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"activation_pending" boolean DEFAULT false NOT NULL,
	"last4" text
);
--> statement-breakpoint
CREATE TABLE "follows" (
	"pda" text NOT NULL,
	"chat_id" bigint NOT NULL,
	CONSTRAINT "follows_pda_chat_id_pk" PRIMARY KEY("pda","chat_id")
);
--> statement-breakpoint
CREATE TABLE "ledger" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"wallet" text NOT NULL,
	"amount" bigint NOT NULL,
	"kind" text NOT NULL,
	"ref" text NOT NULL,
	CONSTRAINT "ledger_kind_ref_unique" UNIQUE("kind","ref"),
	CONSTRAINT "ledger_amount_sign" CHECK ((kind = 'payout') = (amount < 0))
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"card_id" text NOT NULL,
	"amount" bigint NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payouts_amount_positive" CHECK (amount > 0)
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"wallet" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"result" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_intents" (
	"fingerprint" text PRIMARY KEY NOT NULL,
	"pda" text NOT NULL,
	"wallet" text NOT NULL,
	"side" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"signature" text PRIMARY KEY NOT NULL,
	"pda" text NOT NULL,
	"wallet" text NOT NULL,
	"role" text NOT NULL,
	"side" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"token_amount" numeric(20, 0),
	"usdc_amount" bigint,
	"partner_fee" bigint,
	"block_time" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"wallet" text PRIMARY KEY NOT NULL,
	"handle" text,
	"tg_chat_id" bigint,
	"live_card_allowed" boolean DEFAULT false NOT NULL,
	"is_genesis" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_handle_unique" UNIQUE("handle")
);
--> statement-breakpoint
CREATE TABLE "voyage_events" (
	"signature" text NOT NULL,
	"ix_index" integer NOT NULL,
	"pda" text NOT NULL,
	"type" text NOT NULL,
	"data" jsonb NOT NULL,
	"block_time" timestamp with time zone NOT NULL,
	CONSTRAINT "voyage_events_signature_ix_index_pk" PRIMARY KEY("signature","ix_index")
);
--> statement-breakpoint
CREATE TABLE "voyages" (
	"pda" text PRIMARY KEY NOT NULL,
	"voyage_id" numeric(20, 0) NOT NULL,
	"captain" text NOT NULL,
	"mint" text NOT NULL,
	"mode" text NOT NULL,
	"initial_amount" numeric(20, 0) NOT NULL,
	"total_staked" numeric(20, 0) NOT NULL,
	"headstart_secs" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"max_expiry_at" timestamp with time zone NOT NULL,
	"horn_at" timestamp with time zone,
	"auto_horn_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"entry_price" numeric,
	"impact_bps" integer,
	"boarding_open" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"card_id" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "cards_owner_idx" ON "cards" USING btree ("owner");--> statement-breakpoint
CREATE INDEX "ledger_wallet_idx" ON "ledger" USING btree ("wallet");--> statement-breakpoint
CREATE INDEX "payouts_wallet_idx" ON "payouts" USING btree ("wallet");--> statement-breakpoint
CREATE INDEX "trades_pda_idx" ON "trades" USING btree ("pda","block_time");--> statement-breakpoint
CREATE INDEX "trades_pending_idx" ON "trades" USING btree ("signature") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "voyage_events_pda_idx" ON "voyage_events" USING btree ("pda","block_time");--> statement-breakpoint
CREATE INDEX "voyages_captain_idx" ON "voyages" USING btree ("captain");--> statement-breakpoint
CREATE INDEX "voyages_open_idx" ON "voyages" USING btree ("auto_horn_at") WHERE closed_at is null;