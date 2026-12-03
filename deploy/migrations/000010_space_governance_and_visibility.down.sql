DROP TRIGGER IF EXISTS trg_space_join_requests_updated_at ON space_join_requests;
DROP FUNCTION IF EXISTS trg_fn_update_space_join_request_ts();
DROP TABLE IF EXISTS space_bans;
DROP TABLE IF EXISTS space_join_requests;

ALTER TABLE spaces
    DROP CONSTRAINT IF EXISTS chk_spaces_visibility_mode,
    DROP CONSTRAINT IF EXISTS chk_spaces_status,
    DROP COLUMN IF EXISTS join_questions,
    DROP COLUMN IF EXISTS banned_keywords,
    DROP COLUMN IF EXISTS min_account_age_days_to_post,
    DROP COLUMN IF EXISTS min_karma_to_post,
    DROP COLUMN IF EXISTS allowed_thread_types,
    DROP COLUMN IF EXISTS require_flair,
    DROP COLUMN IF EXISTS status,
    DROP COLUMN IF EXISTS visibility_mode;
