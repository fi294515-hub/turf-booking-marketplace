import "server-only";

import { NotFoundError, mapPostgresError } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getCurrentUserContext,
  requireRole,
} from "@/services/auth-context.service";
import type { PublicTurfSummary } from "@/services/turf-discovery.service";

export async function getCurrentCustomerFavoriteIds(): Promise<string[]> {
  const user = await getCurrentUserContext();
  if (!user || user.role !== "customer" || user.status !== "active") {
    return [];
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("favorites")
    .select("turf_id")
    .eq("customer_id", user.id);

  if (error) {
    return [];
  }

  return (data ?? []).map((row) => row.turf_id);
}

export async function getCustomerFavoriteTurfs(): Promise<PublicTurfSummary[]> {
  const user = await requireRole(["customer", "admin"]);
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from("favorites")
    .select(
      `
      turf_id,
      turfs!inner (
        id,
        slug,
        name,
        description,
        address,
        area,
        city,
        latitude,
        longitude,
        base_price_bdt,
        slot_duration_minutes,
        turf_type,
        dimensions,
        is_featured,
        average_rating,
        review_count,
        created_at,
        approval_status,
        is_active,
        turf_images (
          public_url,
          alt_text,
          is_primary,
          sort_order
        ),
        turf_facilities (
          facility_key,
          label
        )
      )
    `,
    )
    .eq("customer_id", user.id)
    .eq("turfs.approval_status", "approved")
    .eq("turfs.is_active", true)
    .order("created_at", { ascending: false });

  if (error) throw mapPostgresError(error);

  return (data ?? []).map((item) => {
    const t = item.turfs as unknown as {
      id: string;
      slug: string;
      name: string;
      description: string;
      address: string;
      area: string;
      city: string;
      latitude: number;
      longitude: number;
      base_price_bdt: number;
      slot_duration_minutes: number;
      turf_type: string | null;
      dimensions: string | null;
      is_featured: boolean;
      average_rating: number;
      review_count: number;
      created_at: string;
      turf_images: {
        public_url: string;
        alt_text: string | null;
        is_primary: boolean;
        sort_order: number;
      }[];
      turf_facilities: { facility_key: string; label: string }[];
    };

    const sortedImages = [...(t.turf_images ?? [])].sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return a.sort_order - b.sort_order;
    });

    return {
      id: t.id,
      slug: t.slug,
      name: t.name,
      description: t.description,
      address: t.address,
      area: t.area,
      city: t.city,
      latitude: Number(t.latitude),
      longitude: Number(t.longitude),
      basePriceBdt: Number(t.base_price_bdt),
      slotDurationMinutes: t.slot_duration_minutes,
      turfType: t.turf_type,
      dimensions: t.dimensions,
      isFeatured: t.is_featured,
      averageRating: Number(t.average_rating),
      reviewCount: t.review_count,
      createdAt: t.created_at,
      primaryImageUrl: sortedImages[0]?.public_url ?? null,
      primaryImageAlt: sortedImages[0]?.alt_text ?? t.name,
      facilities: (t.turf_facilities ?? []).map((f) => ({
        key: f.facility_key,
        label: f.label,
      })),
    };
  });
}

export async function addFavoriteTurf(turfId: string): Promise<{ saved: true }> {
  const user = await requireRole(["customer"]);
  const supabase = await createSupabaseServerClient();

  const { data: turf, error: turfError } = await supabase
    .from("turfs")
    .select("id")
    .eq("id", turfId)
    .eq("approval_status", "approved")
    .eq("is_active", true)
    .maybeSingle();

  if (turfError) throw mapPostgresError(turfError);
  if (!turf) {
    throw new NotFoundError("Approved turf not found.");
  }

  const { error } = await supabase
    .from("favorites")
    .upsert(
      { customer_id: user.id, turf_id: turfId },
      { onConflict: "customer_id,turf_id" },
    );

  if (error) throw mapPostgresError(error);
  return { saved: true };
}

export async function removeFavoriteTurf(
  turfId: string,
): Promise<{ saved: false }> {
  const user = await requireRole(["customer"]);
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase
    .from("favorites")
    .delete()
    .eq("customer_id", user.id)
    .eq("turf_id", turfId);

  if (error) throw mapPostgresError(error);
  return { saved: false };
}
