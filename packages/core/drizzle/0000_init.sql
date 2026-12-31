CREATE TYPE "public"."card_mode" AS ENUM('live', 'sandbox');--> statement-breakpoint
CREATE TYPE "public"."card_type" AS ENUM('standard', 'online');--> statement-breakpoint
CREATE TYPE "public"."ledger_kind" AS ENUM('fee_share', 'payout', 'payout_reversal');--> statement-breakpoint
CREATE TYPE "public"."payout_status" AS ENUM('created', 'processing', 'completed', 'failed', 'no_funds');--> statement-breakpoint
CREATE TYPE "public"."scan_status" AS ENUM('pending', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."trade_role" AS ENUM('captain', 'passenger');--> statement-breakpoint
CREATE TYPE "public"."trade_side" AS ENUM('buy', 'sell');--> statement-breakpoint
CREATE TYPE "public"."trade_status" AS ENUM('pending', 'confirmed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."voyage_event_type" AS ENUM('voyage_opened', 'stake_added', 'horn', 'captain_exited');--> statement-breakpoint
CREATE TYPE "public"."voyage_mode" AS ENUM('blitz', 'conviction');--> statement-breakpoint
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
	"mode" "card_mode" NOT NULL,
	"type" "card_type" NOT NULL,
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
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ledger_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"wallet" text NOT NULL,
	"amount" bigint NOT NULL,
	"kind" "ledger_kind" NOT NULL,
	"ref" text NOT NULL,
	CONSTRAINT "ledger_kind_ref" UNIQUE("kind","ref"),
	CONSTRAINT "ledger_sign" CHECK (("ledger"."kind" = 'payout') = ("ledger"."amount" < 0))
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wallet" text NOT NULL,
	"card_id" text NOT NULL,
	"amount" bigint NOT NULL,
	"status" "payout_status" DEFAULT 'created' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"wallet" text PRIMARY KEY NOT NULL,
	"status" "scan_status" NOT NULL,
	"result" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_intents" (
	"fingerprint" text PRIMARY KEY NOT NULL,
	"pda" text NOT NULL,
	"wallet" text NOT NULL,
	"side" "trade_side" NOT NULL,
	"role" "trade_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"signature" text PRIMARY KEY NOT NULL,
	"pda" text NOT NULL,
	"wallet" text NOT NULL,
	"role" "trade_role" NOT NULL,
	"side" "trade_side" NOT NULL,
	"status" "trade_status" DEFAULT 'pending' NOT NULL,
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
	"type" "voyage_event_type" NOT NULL,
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
	"mode" "voyage_mode" NOT NULL,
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
CREATE INDEX "cards_owner" ON "cards" USING btree ("owner");--> statement-breakpoint
CREATE UNIQUE INDEX "cards_one_live" ON "cards" USING btree ("owner") WHERE "cards"."mode" = 'live' and "cards"."status" <> 'failed';--> statement-breakpoint
CREATE INDEX "ledger_wallet" ON "ledger" USING btree ("wallet");--> statement-breakpoint
CREATE INDEX "payouts_wallet" ON "payouts" USING btree ("wallet");--> statement-breakpoint
CREATE INDEX "trades_pda" ON "trades" USING btree ("pda");--> statement-breakpoint
CREATE INDEX "trades_pending" ON "trades" USING btree ("status") WHERE "trades"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "voyage_events_pda" ON "voyage_events" USING btree ("pda");--> statement-breakpoint
CREATE INDEX "voyages_captain" ON "voyages" USING btree ("captain");