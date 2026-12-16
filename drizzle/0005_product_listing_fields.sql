CREATE TYPE "public"."product_market" AS ENUM('managed', 'vendor', 'farmer');--> statement-breakpoint
ALTER TYPE "public"."product_unit" ADD VALUE 'quintal' BEFORE 'piece';--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "slug" text NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "license_no" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "lead_time" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "min_order" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "market" "product_market" NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "min_order_quantity" numeric(12, 3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "harvest_batch" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "moisture" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "shelf_life" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_market_status_idx" ON "products" USING btree ("market","status");--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_slug_unique" UNIQUE("slug");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_market_owner" CHECK (("products"."market" = 'farmer') = ("products"."farmer_id" is not null));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_min_order_non_negative" CHECK ("products"."min_order_quantity" >= 0);