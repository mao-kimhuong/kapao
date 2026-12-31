CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"code" text,
	"name_en" text NOT NULL,
	"name_km" text NOT NULL,
	"type" text NOT NULL,
	"icon" text DEFAULT 'circle' NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_type" CHECK ("categories"."type" in ('income', 'expense'))
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"khr_per_usd" numeric(10, 2) NOT NULL,
	"wallet_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"note" text,
	"date" date NOT NULL,
	"source" text DEFAULT 'web' NOT NULL,
	"client_id" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_user_client" UNIQUE("user_id","client_id"),
	CONSTRAINT "transactions_type" CHECK ("transactions"."type" in ('income', 'expense')),
	CONSTRAINT "transactions_currency" CHECK ("transactions"."currency" in ('USD', 'KHR')),
	CONSTRAINT "transactions_amount" CHECK ("transactions"."amount" > 0),
	CONSTRAINT "transactions_rate" CHECK ("transactions"."khr_per_usd" > 0),
	CONSTRAINT "transactions_whole_khr" CHECK ("transactions"."currency" <> 'KHR' or "transactions"."amount" = trunc("transactions"."amount")),
	CONSTRAINT "transactions_source" CHECK ("transactions"."source" in ('web', 'telegram', 'recurring', 'ai'))
);
--> statement-breakpoint
CREATE TABLE "transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"from_wallet_id" uuid NOT NULL,
	"from_currency" text NOT NULL,
	"from_amount" numeric(14, 2) NOT NULL,
	"to_wallet_id" uuid NOT NULL,
	"to_currency" text NOT NULL,
	"to_amount" numeric(14, 2) NOT NULL,
	"date" date NOT NULL,
	"note" text,
	"client_id" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transfers_user_client" UNIQUE("user_id","client_id"),
	CONSTRAINT "transfers_currency" CHECK ("transfers"."from_currency" in ('USD', 'KHR') and "transfers"."to_currency" in ('USD', 'KHR')),
	CONSTRAINT "transfers_amount" CHECK ("transfers"."from_amount" > 0 and "transfers"."to_amount" > 0),
	CONSTRAINT "transfers_whole_khr" CHECK (("transfers"."from_currency" <> 'KHR' or "transfers"."from_amount" = trunc("transfers"."from_amount")) and ("transfers"."to_currency" <> 'KHR' or "transfers"."to_amount" = trunc("transfers"."to_amount"))),
	CONSTRAINT "transfers_not_same" CHECK ("transfers"."from_wallet_id" <> "transfers"."to_wallet_id" or "transfers"."from_currency" <> "transfers"."to_currency")
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"main_currency" text DEFAULT 'USD' NOT NULL,
	"khr_per_usd" numeric(10, 2) DEFAULT '4100' NOT NULL,
	"locale" text DEFAULT 'km' NOT NULL,
	"timezone" text DEFAULT 'Asia/Phnom_Penh' NOT NULL,
	"theme" text DEFAULT 'system' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_settings_currency" CHECK ("user_settings"."main_currency" in ('USD', 'KHR')),
	CONSTRAINT "user_settings_rate" CHECK ("user_settings"."khr_per_usd" > 0),
	CONSTRAINT "user_settings_locale" CHECK ("user_settings"."locale" in ('en', 'km')),
	CONSTRAINT "user_settings_theme" CHECK ("user_settings"."theme" in ('system', 'light', 'dark'))
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'cash' NOT NULL,
	"opening_usd" numeric(14, 2) DEFAULT '0' NOT NULL,
	"opening_khr" numeric(14, 2) DEFAULT '0' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallets_user_id_id" UNIQUE("user_id","id"),
	CONSTRAINT "wallets_kind" CHECK ("wallets"."kind" in ('cash', 'bank', 'ewallet')),
	CONSTRAINT "wallets_opening" CHECK ("wallets"."opening_usd" >= 0 and "wallets"."opening_khr" >= 0),
	CONSTRAINT "wallets_whole_khr" CHECK ("wallets"."opening_khr" = trunc("wallets"."opening_khr"))
);
--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_wallet_fk" FOREIGN KEY ("user_id","wallet_id") REFERENCES "public"."wallets"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_wallet_fk" FOREIGN KEY ("user_id","from_wallet_id") REFERENCES "public"."wallets"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_wallet_fk" FOREIGN KEY ("user_id","to_wallet_id") REFERENCES "public"."wallets"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_user_idx" ON "categories" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_system_code" ON "categories" USING btree ("code") WHERE "categories"."user_id" is null;--> statement-breakpoint
CREATE INDEX "transactions_user_date_idx" ON "transactions" USING btree ("user_id","date" DESC NULLS LAST,"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "transactions_user_wallet_idx" ON "transactions" USING btree ("user_id","wallet_id");--> statement-breakpoint
CREATE INDEX "transactions_user_category_idx" ON "transactions" USING btree ("user_id","category_id");--> statement-breakpoint
CREATE INDEX "transfers_user_date_idx" ON "transfers" USING btree ("user_id","date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "wallets_user_idx" ON "wallets" USING btree ("user_id");