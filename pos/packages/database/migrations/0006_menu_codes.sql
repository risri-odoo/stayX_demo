ALTER TABLE "menu_items" ADD COLUMN "code" varchar(64);--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "price_inr" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN "price_usd" numeric(12, 2);--> statement-breakpoint
CREATE UNIQUE INDEX "menu_items_property_code_unique" ON "menu_items" USING btree ("property_id","code");