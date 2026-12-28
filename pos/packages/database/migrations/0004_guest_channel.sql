ALTER TABLE "orders" ADD COLUMN "source" varchar(20) DEFAULT 'staff' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "external_ref" varchar(100);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "external_request_ref" varchar(40);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_method" varchar(30) DEFAULT 'charge_to_room' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_property_source_external_ref_unique" ON "orders" USING btree ("property_id","source","external_ref");