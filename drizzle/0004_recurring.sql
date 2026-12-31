CREATE TABLE "recurring_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"wallet_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"note" text,
	"frequency" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"next_index" integer DEFAULT 0 NOT NULL,
	"next_date" date NOT NULL,
	"paused_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_type" CHECK ("recurring_rules"."type" in ('income', 'expense')),
	CONSTRAINT "recurring_currency" CHECK ("recurring_rules"."currency" in ('USD', 'KHR')),
	CONSTRAINT "recurring_amount" CHECK ("recurring_rules"."amount" > 0),
	CONSTRAINT "recurring_whole_khr" CHECK ("recurring_rules"."currency" <> 'KHR' or "recurring_rules"."amount" = trunc("recurring_rules"."amount")),
	CONSTRAINT "recurring_frequency" CHECK ("recurring_rules"."frequency" in ('weekly', 'monthly', 'yearly')),
	CONSTRAINT "recurring_end" CHECK ("recurring_rules"."end_date" is null or "recurring_rules"."end_date" >= "recurring_rules"."start_date")
);
--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_wallet_fk" FOREIGN KEY ("user_id","wallet_id") REFERENCES "public"."wallets"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurring_user_next_idx" ON "recurring_rules" USING btree ("user_id","next_date");