-- Premium members' first look ahead of Pro: 2 hours → 12 hours (2026-11-29).
-- The members' 24-hour hold is unchanged, so Pro members get the last 12 hours
-- of it (sooner if every Premium member has priced or passed).
update public.app_config set value = '12'::jsonb where key = 'sq_open_first_hours';
