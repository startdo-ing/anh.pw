CREATE INDEX IF NOT EXISTS "memos_metadata_gin_idx" ON "memos" USING gin ("metadata");
CREATE INDEX IF NOT EXISTS "memos_task_due_at_idx" ON "memos" ((("metadata"->'task'->>'dueAt')));
CREATE INDEX IF NOT EXISTS "memos_task_status_idx" ON "memos" ((("metadata"->'task'->>'status')));
