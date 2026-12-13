-- Defense-in-depth row-level security. Policies bind rows to app.workspace_id when withWorkspaceScope() set it.
-- When the setting is unset (plain app queries, migrations, workers), rows stay visible: the app still filters by workspace_id.
-- To make isolation mandatory for a dedicated app role: ALTER TABLE ... FORCE ROW LEVEL SECURITY and connect as a non-owner role.
ALTER TABLE "workspace_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "workspace_members_workspace_isolation" ON "workspace_members" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "media_assets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "media_assets_workspace_isolation" ON "media_assets" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "usage_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "usage_events_workspace_isolation" ON "usage_events" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "workspace_secrets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "workspace_secrets_workspace_isolation" ON "workspace_secrets" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "contact_identities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "contact_identities_workspace_isolation" ON "contact_identities" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "contact_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "contact_tags_workspace_isolation" ON "contact_tags" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "contacts_workspace_isolation" ON "contacts" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "deals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "deals_workspace_isolation" ON "deals" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "pipeline_stages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "pipeline_stages_workspace_isolation" ON "pipeline_stages" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "pipelines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "pipelines_workspace_isolation" ON "pipelines" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tags_workspace_isolation" ON "tags" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "broadcast_recipients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "broadcast_recipients_workspace_isolation" ON "broadcast_recipients" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "broadcasts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "broadcasts_workspace_isolation" ON "broadcasts" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "conversations_workspace_isolation" ON "conversations" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "csat_ratings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "csat_ratings_workspace_isolation" ON "csat_ratings" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "help_articles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "help_articles_workspace_isolation" ON "help_articles" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "help_collections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "help_collections_workspace_isolation" ON "help_collections" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "macros" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "macros_workspace_isolation" ON "macros" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "messages_workspace_isolation" ON "messages" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "sla_policies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sla_policies_workspace_isolation" ON "sla_policies" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "whatsapp_templates_workspace_isolation" ON "whatsapp_templates" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "gmb_approval_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "gmb_approval_requests_workspace_isolation" ON "gmb_approval_requests" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "gmb_approval_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "gmb_approval_rules_workspace_isolation" ON "gmb_approval_rules" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "gmb_locations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "gmb_locations_workspace_isolation" ON "gmb_locations" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "gmb_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "gmb_posts_workspace_isolation" ON "gmb_posts" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "gmb_rank_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "gmb_rank_snapshots_workspace_isolation" ON "gmb_rank_snapshots" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "gmb_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "gmb_reviews_workspace_isolation" ON "gmb_reviews" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "ai_agents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ai_agents_workspace_isolation" ON "ai_agents" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "ai_workflow_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ai_workflow_runs_workspace_isolation" ON "ai_workflow_runs" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "ai_workflow_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ai_workflow_steps_workspace_isolation" ON "ai_workflow_steps" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "ai_workflows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ai_workflows_workspace_isolation" ON "ai_workflows" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "knowledge_bases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "knowledge_bases_workspace_isolation" ON "knowledge_bases" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "knowledge_chunks_workspace_isolation" ON "knowledge_chunks" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "knowledge_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "knowledge_documents_workspace_isolation" ON "knowledge_documents" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));--> statement-breakpoint
ALTER TABLE "mcp_tools" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "mcp_tools_workspace_isolation" ON "mcp_tools" USING (coalesce(current_setting('app.workspace_id', true), '') = '' OR "workspace_id"::text = current_setting('app.workspace_id', true));