DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'reading_automation_job') THEN
		CREATE TYPE reading_automation_job AS ENUM ('x_refresh', 'z_close');
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'automation_run_status') THEN
		CREATE TYPE automation_run_status AS ENUM ('succeeded', 'failed');
	END IF;
END $$;

CREATE TABLE IF NOT EXISTS "reading_automation_runs" (
	"id" serial PRIMARY KEY,
	"job" reading_automation_job NOT NULL,
	"status" automation_run_status NOT NULL,
	"started_at" timestamp NOT NULL,
	"finished_at" timestamp NOT NULL,
	"terminal_count" integer NOT NULL DEFAULT 0,
	"affected_count" integer NOT NULL DEFAULT 0,
	"failure_count" integer NOT NULL DEFAULT 0,
	"error_message" text,
	"created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "reading_automation_runs_job_finished_idx"
	ON "reading_automation_runs" ("job", "finished_at");
