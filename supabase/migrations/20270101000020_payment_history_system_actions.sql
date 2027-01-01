-- ============================================================================
-- Migration 0020: Allow automated system expiration and authorized admin
-- late-payment recovery actions in payment_verification_history
-- ============================================================================

alter table public.payment_verification_history
  alter column acted_by drop not null;

alter table public.payment_verification_history
  drop constraint if exists payment_verification_history_action_check;

alter table public.payment_verification_history
  add constraint payment_verification_history_action_check
  check (
    action in (
      'submitted',
      'verified',
      'rejected',
      'additional_evidence_requested',
      'cash_received',
      'refunded',
      'expired_before_verification',
      'admin_late_recovery_verified'
    )
  );
