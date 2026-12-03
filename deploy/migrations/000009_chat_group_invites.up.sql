-- ==============================================================================
-- Migration: 000009_chat_group_invites.up.sql
-- Mục tiêu: Fix-02 (Tạo nhóm & mời thành viên phải qua hàng đợi đồng ý PENDING -> ACCEPTED/DECLINED/BLOCKED)
-- Target: PostgreSQL 16+
-- ==============================================================================

-- 1. Bổ sung role trên chat_members ('OWNER', 'ADMIN', 'MEMBER')
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'chat_members' AND column_name = 'role'
    ) THEN
        ALTER TABLE chat_members ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'MEMBER';
    END IF;
END $$;

UPDATE chat_members cm
SET role = 'OWNER'
FROM chat_channels cc
WHERE cm.channel_id = cc.id
  AND cc.type = 'GROUP'
  AND cm.user_id = cc.creator_id
  AND cm.role = 'MEMBER';

-- 2. Bảng lời mời tham gia nhóm chat (bắt buộc đồng ý trước khi trở thành thành viên)
CREATE TABLE IF NOT EXISTS chat_group_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel_id UUID NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
    inviter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invitee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'BLOCKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_chat_group_invite_channel_invitee UNIQUE (channel_id, invitee_id),
    CONSTRAINT chk_chat_group_invite_no_self CHECK (inviter_id <> invitee_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_group_invites_invitee_status
    ON chat_group_invites (invitee_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_group_invites_inviter_status
    ON chat_group_invites (inviter_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_group_invites_channel
    ON chat_group_invites (channel_id, status);

DROP TRIGGER IF EXISTS trg_chat_group_invites_updated_at ON chat_group_invites;
CREATE TRIGGER trg_chat_group_invites_updated_at
    BEFORE UPDATE ON chat_group_invites
    FOR EACH ROW
    EXECUTE FUNCTION trg_fn_update_chat_timestamp();
