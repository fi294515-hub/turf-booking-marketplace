-- ============================================================================
-- Migration 0013: Commission Statements, Adjustments & Settlement RPCs (Phase 8)
-- All financial mutations are append-only on `public.commission_ledger`
-- (immutability enforced by `commission_ledger_immutable` trigger) and strictly
-- executable only by `service_role`.
-- ============================================================================

-- 1. Generate or refresh monthly commission statements for a Dhaka calendar month
create or replace function public.engine_generate_monthly_commission_statements(
  p_admin_id uuid,
  p_statement_month date
)
returns table (
  statement_id uuid,
  owner_id uuid,
  statement_month date,
  total_commission_bdt numeric(12,2),
  total_settled_bdt numeric(12,2),
  outstanding_bdt numeric(12,2),
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_month_start_date date;
  v_next_month_date date;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_owner_row record;
  v_stmt_id uuid;
  v_outstanding numeric(12,2);
  v_stmt_status text;
begin
  v_month_start_date := date_trunc('month', p_statement_month)::date;
  v_next_month_date := (v_month_start_date + interval '1 month')::date;

  v_period_start := (v_month_start_date::timestamp at time zone 'Asia/Dhaka');
  v_period_end := (v_next_month_date::timestamp at time zone 'Asia/Dhaka');

  for v_owner_row in
    select
      cl.owner_id,
      coalesce(sum(case when cl.entry_type = 'accrual' then cl.eligible_booking_amount_bdt else 0 end), 0)::numeric(12,2) as eligible_bdt,
      coalesce(sum(case when cl.entry_type = 'accrual' then cl.commission_amount_bdt else 0 end), 0)::numeric(12,2) as accrual_bdt,
      coalesce(sum(case when cl.entry_type in ('adjustment', 'reversal') then cl.commission_amount_bdt else 0 end), 0)::numeric(12,2) as adj_bdt,
      coalesce(sum(case when cl.entry_type = 'settlement' then abs(cl.commission_amount_bdt) else 0 end), 0)::numeric(12,2) as settled_bdt
    from public.commission_ledger cl
    where cl.created_at >= v_period_start
      and cl.created_at < v_period_end
    group by cl.owner_id
  loop
    v_outstanding := greatest(0, v_owner_row.accrual_bdt + v_owner_row.adj_bdt - v_owner_row.settled_bdt);
    v_stmt_status := case
      when v_outstanding <= 0 then 'settled'
      when v_owner_row.settled_bdt > 0 then 'partially_paid'
      else 'issued'
    end;

    insert into public.commission_statements (
      owner_id,
      statement_month,
      period_start,
      period_end,
      total_eligible_bookings_bdt,
      total_commission_bdt,
      total_adjustments_bdt,
      total_settled_bdt,
      outstanding_bdt,
      status,
      issued_at,
      due_at
    ) values (
      v_owner_row.owner_id,
      v_month_start_date,
      v_period_start,
      v_period_end,
      v_owner_row.eligible_bdt,
      v_owner_row.accrual_bdt,
      v_owner_row.adj_bdt,
      v_owner_row.settled_bdt,
      v_outstanding,
      v_stmt_status,
      now(),
      v_period_end + interval '7 days'
    )
    on conflict (owner_id, statement_month) do update
      set total_eligible_bookings_bdt = excluded.total_eligible_bookings_bdt,
          total_commission_bdt = excluded.total_commission_bdt,
          total_adjustments_bdt = excluded.total_adjustments_bdt,
          total_settled_bdt = excluded.total_settled_bdt,
          outstanding_bdt = excluded.outstanding_bdt,
          status = excluded.status,
          issued_at = coalesce(public.commission_statements.issued_at, now())
    returning id into v_stmt_id;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_owner_row.owner_id,
      'commission.statement_generated',
      'in_app',
      format('Monthly Commission Statement (%s)', to_char(v_month_start_date, 'YYYY-MM')),
      format('Your commission statement for %s has been issued. Outstanding balance: ৳%s.', to_char(v_month_start_date, 'Mon YYYY'), v_outstanding),
      '/owner/commissions',
      'sent'
    );

    return query select
      v_stmt_id,
      v_owner_row.owner_id,
      v_month_start_date,
      v_owner_row.accrual_bdt,
      v_owner_row.settled_bdt,
      v_outstanding,
      v_stmt_status;
  end loop;

  return;
end;
$$;

-- 2. Append immutable commission adjustment or reversal entry (never edits/deletes history)
create or replace function public.engine_record_commission_adjustment(
  p_admin_id uuid,
  p_owner_id uuid,
  p_entry_type public.commission_entry_type,
  p_amount_bdt numeric(12,2),
  p_reason text,
  p_booking_id uuid default null,
  p_statement_id uuid default null
)
returns table (
  ledger_id uuid,
  owner_id uuid,
  entry_type public.commission_entry_type,
  commission_amount_bdt numeric(12,2)
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_clean_reason text;
  v_new_id uuid;
  v_stmt record;
  v_next_out numeric(12,2);
begin
  if p_entry_type not in ('adjustment', 'reversal') then
    raise exception 'Entry type must be adjustment or reversal' using errcode = '22023';
  end if;

  if p_amount_bdt = 0 then
    raise exception 'Adjustment or reversal amount cannot be zero' using errcode = '22023';
  end if;

  if p_entry_type = 'reversal' and p_amount_bdt > 0 then
    raise exception 'Reversal amount must be negative' using errcode = '22023';
  end if;

  v_clean_reason := trim(coalesce(p_reason, ''));
  if length(v_clean_reason) < 5 then
    raise exception 'Provide an audit reason of at least 5 characters' using errcode = '22023';
  end if;

  if not exists (select 1 from public.users u where u.id = p_owner_id and u.role = 'owner') then
    raise exception 'Referenced turf owner does not exist' using errcode = '23503';
  end if;

  insert into public.commission_ledger (
    booking_id,
    owner_id,
    statement_id,
    entry_type,
    eligible_booking_amount_bdt,
    commission_rate,
    commission_amount_bdt,
    reason,
    created_by
  ) values (
    p_booking_id,
    p_owner_id,
    p_statement_id,
    p_entry_type,
    0.00,
    0.00,
    p_amount_bdt,
    v_clean_reason,
    p_admin_id
  )
  returning id into v_new_id;

  if p_statement_id is not null then
    select cs.id, cs.total_commission_bdt, cs.total_adjustments_bdt, cs.total_settled_bdt
      into v_stmt
    from public.commission_statements cs
    where cs.id = p_statement_id and cs.owner_id = p_owner_id
    for update;

    if v_stmt.id is not null then
      v_next_out := greatest(0, v_stmt.total_commission_bdt + (v_stmt.total_adjustments_bdt + p_amount_bdt) - v_stmt.total_settled_bdt);
      update public.commission_statements
      set total_adjustments_bdt = v_stmt.total_adjustments_bdt + p_amount_bdt,
          outstanding_bdt = v_next_out,
          status = case
            when v_next_out <= 0 then 'settled'
            when v_stmt.total_settled_bdt > 0 then 'partially_paid'
            else status
          end
      where id = v_stmt.id;
    end if;
  end if;

  return query select v_new_id, p_owner_id, p_entry_type, p_amount_bdt;
end;
$$;

-- 3. Owner submits a commission settlement payment for admin confirmation
create or replace function public.engine_owner_submit_commission_payment(
  p_owner_id uuid,
  p_amount_bdt numeric(12,2),
  p_payment_method public.payment_method,
  p_transaction_reference text,
  p_statement_id uuid default null,
  p_notes text default null
)
returns table (
  commission_payment_id uuid,
  status text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_clean_ref text;
  v_new_id uuid;
begin
  if p_amount_bdt <= 0 then
    raise exception 'Settlement amount must be greater than zero' using errcode = '22023';
  end if;

  v_clean_ref := nullif(trim(coalesce(p_transaction_reference, '')), '');
  if v_clean_ref is null or length(v_clean_ref) < 3 then
    raise exception 'Provide a valid settlement transaction reference (min 3 chars)'
      using errcode = '22023';
  end if;

  if p_statement_id is not null and not exists (
    select 1 from public.commission_statements cs
    where cs.id = p_statement_id and cs.owner_id = p_owner_id
  ) then
    raise exception 'Selected commission statement does not belong to your account'
      using errcode = '42501';
  end if;

  insert into public.commission_payments (
    owner_id,
    statement_id,
    amount_bdt,
    payment_method,
    transaction_reference,
    paid_at,
    status,
    submitted_by,
    notes
  ) values (
    p_owner_id,
    p_statement_id,
    p_amount_bdt,
    p_payment_method,
    v_clean_ref,
    now(),
    'submitted',
    p_owner_id,
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_new_id;

  return query select v_new_id, 'submitted'::text;
end;
$$;

-- 4. Admin confirms or rejects an owner's commission settlement payment
create or replace function public.engine_admin_confirm_commission_payment(
  p_admin_id uuid,
  p_commission_payment_id uuid,
  p_decision text,
  p_notes text default null
)
returns table (
  commission_payment_id uuid,
  status text,
  ledger_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_pay record;
  v_stmt record;
  v_clean_notes text;
  v_ledger_id uuid := null;
  v_new_settled numeric(12,2);
  v_new_out numeric(12,2);
begin
  select cp.id, cp.owner_id, cp.statement_id, cp.amount_bdt, cp.payment_method,
         cp.transaction_reference, cp.status
    into v_pay
  from public.commission_payments cp
  where cp.id = p_commission_payment_id
  for update;

  if v_pay.id is null then
    raise exception 'Commission payment record not found' using errcode = 'P0002';
  end if;

  if v_pay.status <> 'submitted' then
    raise exception 'Commission payment has already been %', v_pay.status using errcode = '22023';
  end if;

  v_clean_notes := nullif(trim(coalesce(p_notes, '')), '');

  if p_decision = 'confirm' then
    update public.commission_payments
    set status = 'confirmed',
        confirmed_by = p_admin_id,
        confirmed_at = now(),
        notes = coalesce(v_clean_notes, notes)
    where id = v_pay.id;

    -- Append immutable negative settlement ledger entry
    insert into public.commission_ledger (
      booking_id,
      owner_id,
      statement_id,
      entry_type,
      eligible_booking_amount_bdt,
      commission_rate,
      commission_amount_bdt,
      reason,
      settlement_reference,
      created_by
    ) values (
      null,
      v_pay.owner_id,
      v_pay.statement_id,
      'settlement',
      0.00,
      0.00,
      -v_pay.amount_bdt,
      coalesce(v_clean_notes, format('Commission settlement confirmed (%s)', v_pay.payment_method)),
      v_pay.transaction_reference,
      p_admin_id
    )
    returning id into v_ledger_id;

    if v_pay.statement_id is not null then
      select cs.id, cs.total_commission_bdt, cs.total_adjustments_bdt, cs.total_settled_bdt
        into v_stmt
      from public.commission_statements cs
      where cs.id = v_pay.statement_id
      for update;

      if v_stmt.id is not null then
        v_new_settled := v_stmt.total_settled_bdt + v_pay.amount_bdt;
        v_new_out := greatest(0, v_stmt.total_commission_bdt + v_stmt.total_adjustments_bdt - v_new_settled);
        update public.commission_statements
        set total_settled_bdt = v_new_settled,
            outstanding_bdt = v_new_out,
            status = case
              when v_new_out <= 0 then 'settled'
              else 'partially_paid'
            end
        where id = v_stmt.id;
      end if;
    end if;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_pay.owner_id,
      'commission.settlement_confirmed',
      'in_app',
      'Commission Settlement Confirmed',
      format('Your commission settlement of ৳%s (Ref: %s) has been confirmed.', v_pay.amount_bdt, coalesce(v_pay.transaction_reference, 'N/A')),
      '/owner/commissions',
      'sent'
    );

    return query select v_pay.id, 'confirmed'::text, v_ledger_id;
    return;
  elsif p_decision = 'reject' then
    if v_clean_notes is null or length(v_clean_notes) < 5 then
      raise exception 'Provide a rejection reason of at least 5 characters' using errcode = '22023';
    end if;

    update public.commission_payments
    set status = 'rejected',
        confirmed_by = p_admin_id,
        confirmed_at = now(),
        notes = v_clean_notes
    where id = v_pay.id;

    insert into public.notifications (user_id, event_type, channel, title, body, action_url, delivery_status)
    values (
      v_pay.owner_id,
      'commission.settlement_rejected',
      'in_app',
      'Commission Settlement Rejected',
      format('Your commission settlement of ৳%s was rejected: %s', v_pay.amount_bdt, v_clean_notes),
      '/owner/commissions',
      'sent'
    );

    return query select v_pay.id, 'rejected'::text, null::uuid;
    return;
  else
    raise exception 'Invalid settlement decision' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.engine_generate_monthly_commission_statements(uuid, date) from public, anon, authenticated;
revoke all on function public.engine_record_commission_adjustment(uuid, uuid, public.commission_entry_type, numeric, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.engine_owner_submit_commission_payment(uuid, numeric, public.payment_method, text, uuid, text) from public, anon, authenticated;
revoke all on function public.engine_admin_confirm_commission_payment(uuid, uuid, text, text) from public, anon, authenticated;

grant execute on function public.engine_generate_monthly_commission_statements(uuid, date) to service_role;
grant execute on function public.engine_record_commission_adjustment(uuid, uuid, public.commission_entry_type, numeric, text, uuid, uuid) to service_role;
grant execute on function public.engine_owner_submit_commission_payment(uuid, numeric, public.payment_method, text, uuid, text) to service_role;
grant execute on function public.engine_admin_confirm_commission_payment(uuid, uuid, text, text) to service_role;
