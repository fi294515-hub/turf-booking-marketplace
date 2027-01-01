-- ============================================================================
-- Migration 0024: Remove legacy broad platform_settings_select (qual=true)
-- policy so non-admin authenticated callers can only read safe policy keys
-- ============================================================================

drop policy if exists "platform_settings_select" on public.platform_settings;
