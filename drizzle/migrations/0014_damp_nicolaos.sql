CREATE TABLE "team_push_deliveries" (
	"id" serial PRIMARY KEY NOT NULL,
	"endpoint" text NOT NULL,
	"match_id" integer NOT NULL,
	"event_type" varchar(16) NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_push_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"team_id" integer NOT NULL,
	"notify_kickoff" boolean DEFAULT true NOT NULL,
	"lead_time" varchar(8) DEFAULT '2h' NOT NULL,
	"notify_results" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_push_deliveries" ADD CONSTRAINT "team_push_deliveries_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_push_subscriptions" ADD CONSTRAINT "team_push_subscriptions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "team_push_deliveries_endpoint_match_event_idx" ON "team_push_deliveries" USING btree ("endpoint","match_id","event_type");--> statement-breakpoint
CREATE INDEX "team_push_deliveries_match_id_idx" ON "team_push_deliveries" USING btree ("match_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_push_subscriptions_endpoint_team_id_idx" ON "team_push_subscriptions" USING btree ("endpoint","team_id");--> statement-breakpoint
CREATE INDEX "team_push_subscriptions_team_id_idx" ON "team_push_subscriptions" USING btree ("team_id");