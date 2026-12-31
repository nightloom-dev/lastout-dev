CREATE TABLE "alarms" (
	"pda" text NOT NULL,
	"chat_id" bigint NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alarms_pda_chat_id_pk" PRIMARY KEY("pda","chat_id")
);
