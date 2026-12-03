DROP TRIGGER IF EXISTS trg_chat_group_invites_updated_at ON chat_group_invites;
DROP TABLE IF EXISTS chat_group_invites;
ALTER TABLE chat_members DROP COLUMN IF EXISTS role;
