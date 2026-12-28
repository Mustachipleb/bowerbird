CREATE TABLE "exit_feedback" (
	"reason" text NOT NULL,
	"day" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "resting_indefinitely" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "exit_feedback_reason_idx" ON "exit_feedback" USING btree ("reason");