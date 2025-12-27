ALTER TABLE "comments" ALTER COLUMN "id" SET DATA TYPE uuid;--> statement-breakpoint
ALTER TABLE "comments" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();--> statement-breakpoint
ALTER TABLE "comments" ALTER COLUMN "feature_id" SET DATA TYPE uuid;--> statement-breakpoint
ALTER TABLE "features" ALTER COLUMN "id" SET DATA TYPE uuid;--> statement-breakpoint
ALTER TABLE "features" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();--> statement-breakpoint
ALTER TABLE "votes" ALTER COLUMN "id" SET DATA TYPE uuid;--> statement-breakpoint
ALTER TABLE "votes" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();--> statement-breakpoint
ALTER TABLE "votes" ALTER COLUMN "feature_id" SET DATA TYPE uuid;--> statement-breakpoint
CREATE INDEX "comments_feature_id_idx" ON "comments" USING btree ("feature_id");--> statement-breakpoint
CREATE INDEX "comments_user_id_idx" ON "comments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "comments_created_at_idx" ON "comments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "comments_feature_id_created_at_idx" ON "comments" USING btree ("feature_id","created_at");--> statement-breakpoint
CREATE INDEX "features_status_idx" ON "features" USING btree ("status");--> statement-breakpoint
CREATE INDEX "features_user_id_idx" ON "features" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "features_created_at_idx" ON "features" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "features_status_created_at_idx" ON "features" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role");--> statement-breakpoint
CREATE INDEX "votes_user_id_idx" ON "votes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "votes_feature_id_idx" ON "votes" USING btree ("feature_id");--> statement-breakpoint
CREATE INDEX "votes_vote_type_idx" ON "votes" USING btree ("vote_type");--> statement-breakpoint
ALTER TABLE "features" DROP COLUMN "upvote_count";--> statement-breakpoint
ALTER TABLE "features" DROP COLUMN "downvote_count";--> statement-breakpoint
ALTER TABLE "features" DROP COLUMN "vote_score";