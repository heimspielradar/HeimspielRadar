CREATE TABLE "match_player_stats" (
	"id" serial PRIMARY KEY NOT NULL,
	"match_id" integer NOT NULL,
	"league_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"person_id" integer DEFAULT 0 NOT NULL,
	"dbb_player_id" integer,
	"first_name" text,
	"last_name" text,
	"jersey_no" text,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"pts" integer DEFAULT 0 NOT NULL,
	"two_made" integer DEFAULT 0 NOT NULL,
	"three_made" integer DEFAULT 0 NOT NULL,
	"ft_made" integer DEFAULT 0 NOT NULL,
	"ft_att" integer DEFAULT 0 NOT NULL,
	"fouls" integer DEFAULT 0 NOT NULL,
	"eff" integer DEFAULT 0 NOT NULL,
	"minutes" integer DEFAULT 0 NOT NULL,
	"reb_off" integer DEFAULT 0 NOT NULL,
	"reb_def" integer DEFAULT 0 NOT NULL,
	"reb_total" integer DEFAULT 0 NOT NULL,
	"assists" integer DEFAULT 0 NOT NULL,
	"steals" integer DEFAULT 0 NOT NULL,
	"blocks" integer DEFAULT 0 NOT NULL,
	"turnovers" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leagues" ADD COLUMN "boxscores_tracked_at" timestamp;--> statement-breakpoint
ALTER TABLE "leagues" ADD COLUMN "boxscores_synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "quarter_scores" jsonb;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "boxscore_synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "match_player_stats" ADD CONSTRAINT "match_player_stats_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_player_stats" ADD CONSTRAINT "match_player_stats_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_player_stats" ADD CONSTRAINT "match_player_stats_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_player_stats_match_id_idx" ON "match_player_stats" USING btree ("match_id");--> statement-breakpoint
CREATE INDEX "match_player_stats_league_person_idx" ON "match_player_stats" USING btree ("league_id","person_id");--> statement-breakpoint
CREATE INDEX "match_player_stats_team_person_idx" ON "match_player_stats" USING btree ("team_id","person_id");