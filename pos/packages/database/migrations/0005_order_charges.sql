ALTER TABLE "orders" ADD COLUMN "gst_rate_percent" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "service_charge_percent" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "tax_total" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "service_charge" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "grand_total" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "gst_rate_percent" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "service_charge_percent" numeric(5, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD COLUMN "post_payment_methods" varchar(100) DEFAULT 'charge_to_room' NOT NULL;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_rates_range" CHECK ("properties"."gst_rate_percent" >= 0 AND "properties"."gst_rate_percent" <= 100 AND "properties"."service_charge_percent" >= 0 AND "properties"."service_charge_percent" <= 100);