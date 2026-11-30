ALTER TABLE commands ADD COLUMN IF NOT EXISTS conversation_id UUID;
CREATE INDEX IF NOT EXISTS commands_conversation_time_idx ON commands(conversation_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS commands_one_pending_sale_per_conversation ON commands(conversation_id) WHERE conversation_id IS NOT NULL AND status='draft_ready';