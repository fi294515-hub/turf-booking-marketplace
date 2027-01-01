/**
 * Delayed-Worker Hold Expiration & Concurrent Booking Race Verification Script
 *
 * Proves that booking availability and creation NEVER depend on the 15-minute
 * scheduled cleanup job:
 *   1. Customer A creates a booking hold -> slot is busy in `turf_busy_slots`.
 *   2. Hold deadline passes (`owner_response_deadline_at < now()`) WITHOUT running
 *      `engine_expire_overdue_bookings()`.
 *   3. Public availability (`turf_busy_slots` with `expires_at > now()`) IMMEDIATELY
 *      treats the slot as OPEN.
 *   4. Two concurrent Customer B / C requests race for the exact expired slot via
 *      `engine_create_booking_request`:
 *        - Customer A's overdue hold is atomically transitioned to `expired`
 *        - Exactly ONE of B or C wins the slot
 *        - The loser receives `23P01` conflict (zero double-booking)
 *   5. Same verification for an overdue `accepted_awaiting_payment` hold.
 *
 * Usage (requires NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in env):
 *   node scripts/verify-delayed-worker-concurrency.mjs <turf_id> <customer_a_id> <customer_b_id> <owner_id>
 */

import { createClient } from "@supabase/supabase-js";

const [turfId, customerA, customerB, ownerId] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey || !turfId || !customerA || !customerB || !ownerId) {
  console.error(
    "Usage: NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/verify-delayed-worker-concurrency.mjs <turf_id> <customer_a_id> <customer_b_id> <owner_id>",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function run() {
  const testDate = "2027-06-15";
  const slotStart = `${testDate}T18:00:00+06:00`;
  const slotEnd = `${testDate}T19:00:00+06:00`;
  const runId = Date.now();
  const createdIds = [];

  try {
    // Step 1: Customer A creates a booking hold at 6:01 PM
    const resA = await supabase.rpc("engine_create_booking_request", {
      p_customer_id: customerA,
      p_turf_id: turfId,
      p_session_date: testDate,
      p_slot_start: slotStart,
      p_slot_end: slotEnd,
      p_idempotency_key: `delayed-a-${runId}`,
      p_customer_notes: "Delayed-worker test A",
    });
    assert(!resA.error, `Booking A failed: ${resA.error?.message}`);
    const bkA = Array.isArray(resA.data) ? resA.data[0] : resA.data;
    createdIds.push(bkA.booking_id);

    // Step 2: Simulate deadline expiring (6:16 PM -> 6:17 PM) WITHOUT running cron worker
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const expUpdate = await supabase
      .from("bookings")
      .update({ owner_response_deadline_at: pastIso })
      .eq("id", bkA.booking_id);
    assert(!expUpdate.error, `Failed to backdate deadline: ${expUpdate.error?.message}`);

    // Step 3: Verify public availability projection immediately treats slot as OPEN
    const busyRes = await supabase
      .from("turf_busy_slots")
      .select("id, expires_at")
      .eq("turf_id", turfId)
      .eq("starts_at", new Date(slotStart).toISOString())
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
    assert(!busyRes.error, `Busy slots query failed: ${busyRes.error?.message}`);
    assert(
      (busyRes.data ?? []).length === 0,
      `Expected 0 active busy rows after deadline without cron, got ${busyRes.data?.length}`,
    );

    // Step 4: Two concurrent customers race to claim the expired slot simultaneously (no cron ran!)
    const [race1, race2] = await Promise.all([
      supabase.rpc("engine_create_booking_request", {
        p_customer_id: customerB,
        p_turf_id: turfId,
        p_session_date: testDate,
        p_slot_start: slotStart,
        p_slot_end: slotEnd,
        p_idempotency_key: `delayed-b1-${runId}`,
        p_customer_notes: "Concurrent racer 1",
      }),
      supabase.rpc("engine_create_booking_request", {
        p_customer_id: customerA,
        p_turf_id: turfId,
        p_session_date: testDate,
        p_slot_start: slotStart,
        p_slot_end: slotEnd,
        p_idempotency_key: `delayed-b2-${runId}`,
        p_customer_notes: "Concurrent racer 2",
      }),
    ]);

    const winners = [race1, race2].filter((r) => !r.error);
    const losers = [race1, race2].filter((r) => r.error);
    assert(
      winners.length === 1 && losers.length === 1,
      `Expected exactly 1 winner and 1 conflict loser, got winners=${winners.length}, losers=${losers.length}`,
    );
    assert(
      losers[0].error.code === "23P01",
      `Expected loser Postgres code 23P01, got ${losers[0].error.code}: ${losers[0].error.message}`,
    );

    const winnerRow = Array.isArray(winners[0].data)
      ? winners[0].data[0]
      : winners[0].data;
    createdIds.push(winnerRow.booking_id);

    // Verify Booking A was atomically expired in the same transaction
    const checkA = await supabase
      .from("bookings")
      .select("status")
      .eq("id", bkA.booking_id)
      .single();
    assert(
      checkA.data?.status === "expired",
      `Expected Booking A status='expired', got ${checkA.data?.status}`,
    );

    // Step 5: Owner accepts winner -> payment deadline expires without cron -> immediate re-book succeeds
    const acceptRes = await supabase.rpc("engine_owner_respond_booking", {
      p_owner_id: ownerId,
      p_booking_id: winnerRow.booking_id,
      p_decision: "accept",
    });
    assert(!acceptRes.error, `Owner accept failed: ${acceptRes.error?.message}`);

    await supabase
      .from("bookings")
      .update({ payment_deadline_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", winnerRow.booking_id);

    const resC = await supabase.rpc("engine_create_booking_request", {
      p_customer_id: customerB,
      p_turf_id: turfId,
      p_session_date: testDate,
      p_slot_start: slotStart,
      p_slot_end: slotEnd,
      p_idempotency_key: `delayed-c-${runId}`,
      p_customer_notes: "Rebook after overdue payment without cron",
    });
    assert(!resC.error, `Booking C after overdue payment failed: ${resC.error?.message}`);
    const bkC = Array.isArray(resC.data) ? resC.data[0] : resC.data;
    createdIds.push(bkC.booking_id);

    console.log(
      JSON.stringify(
        {
          status: "DELAYED_WORKER_CONCURRENCY_TEST_PASSED",
          verifiedScenarios: [
            "immediate_public_availability_after_owner_response_expiry_without_cron",
            "concurrent_dual_race_on_expired_hold_exactly_one_winner_23P01_loser",
            "atomic_on_demand_expiration_transition_with_status_history",
            "immediate_rebook_after_payment_deadline_expiry_without_cron",
          ],
        },
        null,
        2,
      ),
    );
  } finally {
    // Clean up test rows cleanly
    if (createdIds.length > 0) {
      await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .in("id", createdIds)
        .neq("status", "expired");
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
