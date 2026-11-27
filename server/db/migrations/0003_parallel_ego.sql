-- Hand-edited: remove the viewer role.
-- 1) Keep audit history of viewer actions, but detach it from the user being deleted (name kept in detail).
UPDATE "audit_logs" a SET "actor_id" = NULL,
  "detail" = COALESCE(a."detail", '{}'::jsonb) || jsonb_build_object('removedActor', u."name", 'removedRole', 'viewer')
FROM "users" u
WHERE a."actor_id" = u."id" AND u."role" = 'viewer';--> statement-breakpoint
-- 2) Drop viewer demo users (no customer, quote or rule setting can reference a viewer).
DELETE FROM "users" WHERE "role" = 'viewer';--> statement-breakpoint
-- 3) Rebuild the enum without 'viewer'.
ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."user_role";--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('sales', 'approver');--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE "public"."user_role" USING "role"::"public"."user_role";