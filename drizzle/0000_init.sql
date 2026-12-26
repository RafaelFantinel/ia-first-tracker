CREATE TYPE "public"."complexity" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."demand_type" AS ENUM('feature', 'bug', 'tech_improvement', 'other');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('entered_dev', 'pr_opened', 'entered_qa', 'qa_started', 'qa_returned', 'qa_approved', 'defect_escaped', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."developer_level" AS ENUM('junior', 'pleno', 'senior');--> statement-breakpoint
CREATE TYPE "public"."period_kind" AS ENUM('baseline', 'pilot');--> statement-breakpoint
CREATE TYPE "public"."return_reason" AS ENUM('ambiguous_rule', 'bug', 'missing_test', 'environment', 'test_data', 'regression', 'contract', 'other');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('tech_lead', 'dev', 'qa');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('low', 'medium', 'high', 'critical');--> statement-breakpoint
CREATE TYPE "public"."story_stage" AS ENUM('backlog', 'in_dev', 'pr_open', 'qa_queue', 'in_qa', 'returned', 'approved', 'cancelled');--> statement-breakpoint
CREATE TABLE "escaped_defects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"severity" "severity" NOT NULL,
	"description" text NOT NULL,
	"external_url" text,
	"discovered_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "measurement_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"squad_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "period_kind" NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "measurement_periods_range_check" CHECK ("measurement_periods"."ends_on" >= "measurement_periods"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "qa_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"reason" "return_reason" NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "squad_members" (
	"squad_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "member_role" NOT NULL,
	"developer_level" "developer_level",
	CONSTRAINT "squad_members_squad_id_user_id_pk" PRIMARY KEY("squad_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "squads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"squad_id" uuid NOT NULL,
	"external_key" text,
	"external_url" text,
	"title" text NOT NULL,
	"developer_id" uuid NOT NULL,
	"developer_level" "developer_level",
	"demand_type" "demand_type" NOT NULL,
	"complexity" "complexity" NOT NULL,
	"skill_used" text,
	"has_test_evidence" boolean DEFAULT false NOT NULL,
	"plan_reviewed_by_lead" boolean DEFAULT false NOT NULL,
	"pr_url" text,
	"status" "story_stage" DEFAULT 'backlog' NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "story_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigserial NOT NULL,
	"story_id" uuid NOT NULL,
	"event_type" "event_type" NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_late" boolean DEFAULT false NOT NULL,
	"invalidated_at" timestamp with time zone,
	"invalidated_by" uuid,
	"invalidation_reason" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "story_events_invalidation_check" CHECK (("story_events"."invalidated_at" is null) = ("story_events"."invalidated_by" is null) and ("story_events"."invalidated_at" is null) = ("story_events"."invalidation_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "escaped_defects" ADD CONSTRAINT "escaped_defects_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escaped_defects" ADD CONSTRAINT "escaped_defects_event_id_story_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."story_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "measurement_periods" ADD CONSTRAINT "measurement_periods_squad_id_squads_id_fk" FOREIGN KEY ("squad_id") REFERENCES "public"."squads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_returns" ADD CONSTRAINT "qa_returns_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_returns" ADD CONSTRAINT "qa_returns_event_id_story_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."story_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_members" ADD CONSTRAINT "squad_members_squad_id_squads_id_fk" FOREIGN KEY ("squad_id") REFERENCES "public"."squads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_members" ADD CONSTRAINT "squad_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_squad_id_squads_id_fk" FOREIGN KEY ("squad_id") REFERENCES "public"."squads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_developer_id_users_id_fk" FOREIGN KEY ("developer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "story_events" ADD CONSTRAINT "story_events_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "story_events" ADD CONSTRAINT "story_events_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "story_events" ADD CONSTRAINT "story_events_invalidated_by_users_id_fk" FOREIGN KEY ("invalidated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "escaped_defects_event_idx" ON "escaped_defects" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "escaped_defects_story_idx" ON "escaped_defects" USING btree ("story_id");--> statement-breakpoint
CREATE INDEX "measurement_periods_squad_idx" ON "measurement_periods" USING btree ("squad_id");--> statement-breakpoint
CREATE UNIQUE INDEX "qa_returns_event_idx" ON "qa_returns" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "qa_returns_story_idx" ON "qa_returns" USING btree ("story_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "squad_members_user_idx" ON "squad_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "stories_squad_status_idx" ON "stories" USING btree ("squad_id","status");--> statement-breakpoint
CREATE INDEX "story_events_story_idx" ON "story_events" USING btree ("story_id","occurred_at");