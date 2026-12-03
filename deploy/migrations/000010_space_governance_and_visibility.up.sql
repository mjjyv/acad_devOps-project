-- ==============================================================================
-- Migration: 000010_space_governance_and_visibility.up.sql
-- Mục tiêu: Hoàn thiện Phân hệ Space Governance & Gatekeeping (docs/notes/functions-space.md):
--   1. Visibility Mode ('PUBLIC' | 'RESTRICTED' | 'PRIVATE'), Status ('ACTIVE' | 'ARCHIVED')
--   2. Content & Gatekeeping rules trên bảng spaces:
--      require_flair, allowed_thread_types, min_karma_to_post,
--      min_account_age_days_to_post, banned_keywords, join_questions
--   3. Bảng space_join_requests (Xin gia nhập cho RESTRICTED / PRIVATE)
--   4. Bảng space_bans (Cấm BANNED & Tắt tiếng MUTED cấp Space + hỗ trợ hết hạn)
-- ==============================================================================

ALTER TABLE spaces
    ADD COLUMN IF NOT EXISTS visibility_mode VARCHAR(16) NOT NULL DEFAULT 'PUBLIC',
    ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS require_flair BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS allowed_thread_types TEXT[] NOT NULL DEFAULT ARRAY['TEXT','LINK','MEDIA']::TEXT[],
    ADD COLUMN IF NOT EXISTS min_karma_to_post INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS min_account_age_days_to_post INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS banned_keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS join_questions JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill visibility_mode từ cột is_private hiện có
UPDATE spaces
SET visibility_mode = CASE WHEN is_private THEN 'PRIVATE' ELSE 'PUBLIC' END;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_spaces_visibility_mode'
    ) THEN
        ALTER TABLE spaces
            ADD CONSTRAINT chk_spaces_visibility_mode
            CHECK (visibility_mode IN ('PUBLIC', 'RESTRICTED', 'PRIVATE'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_spaces_status'
    ) THEN
        ALTER TABLE spaces
            ADD CONSTRAINT chk_spaces_status
            CHECK (status IN ('ACTIVE', 'ARCHIVED'));
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS space_join_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    answers JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_space_join_requests_space_status
    ON space_join_requests (space_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_space_join_requests_pending
    ON space_join_requests (space_id, user_id)
    WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS space_bans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ban_type VARCHAR(16) NOT NULL CHECK (ban_type IN ('BANNED', 'MUTED')),
    reason TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ,
    banned_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (space_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_space_bans_space_type
    ON space_bans (space_id, ban_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_space_bans_user
    ON space_bans (user_id, space_id);

CREATE OR REPLACE FUNCTION trg_fn_update_space_join_request_ts()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_space_join_requests_updated_at ON space_join_requests;
CREATE TRIGGER trg_space_join_requests_updated_at
    BEFORE UPDATE ON space_join_requests
    FOR EACH ROW
    EXECUTE FUNCTION trg_fn_update_space_join_request_ts();
