CREATE TABLE "ai_summaries" (
	"user_id" uuid NOT NULL,
	"month" text NOT NULL,
	"locale" text NOT NULL,
	"facts_hash" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_summaries_user_id_month_locale_pk" PRIMARY KEY("user_id","month","locale")
);
--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"month" date NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_usage_kind" CHECK ("ai_usage"."kind" in ('text', 'receipt', 'voice', 'summary'))
);
--> statement-breakpoint
ALTER TABLE "telegram_drafts" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "telegram_drafts" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "telegram_drafts" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "ai_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_summaries" ADD CONSTRAINT "ai_summaries_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_user_month_idx" ON "ai_usage" USING btree ("user_id","month");