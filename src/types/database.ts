export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      admin_approval_requests: {
        Row: {
          action_type: string
          approved_by: string | null
          created_at: string
          executed_at: string | null
          expires_at: string
          id: string
          payload: NonNullable<Json>
          reason: string
          requested_by: string
          review_notes: string | null
          reviewed_at: string | null
          status: string
          target_user_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          approved_by?: string | null
          created_at?: string
          executed_at?: string | null
          expires_at?: string
          id?: string
          payload?: NonNullable<Json>
          reason: string
          requested_by: string
          review_notes?: string | null
          reviewed_at?: string | null
          status?: string
          target_user_id?: string | null
          updated_at?: string
        }
        Update: {
          action_type?: string
          approved_by?: string | null
          created_at?: string
          executed_at?: string | null
          expires_at?: string
          id?: string
          payload?: NonNullable<Json>
          reason?: string
          requested_by?: string
          review_notes?: string | null
          reviewed_at?: string | null
          status?: string
          target_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_approval_requests_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_approval_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_approval_requests_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          is_active: boolean
          starts_at: string
          target_role: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          starts_at?: string
          target_role?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          starts_at?: string
          target_role?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: Database["public"]["Enums"]["user_role"] | null
          after_state: Json | null
          before_state: Json | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: unknown
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_role?: Database["public"]["Enums"]["user_role"] | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: unknown
          reason?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: Database["public"]["Enums"]["user_role"] | null
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: unknown
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_periods: {
        Row: {
          block_type: string
          created_at: string
          created_by: string
          ends_at: string
          id: string
          period_range: unknown
          reason: string
          starts_at: string
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          block_type?: string
          created_at?: string
          created_by: string
          ends_at: string
          id?: string
          period_range?: never
          reason: string
          starts_at: string
          turf_id: string
          updated_at?: string
        }
        Update: {
          block_type?: string
          created_at?: string
          created_by?: string
          ends_at?: string
          id?: string
          period_range?: never
          reason?: string
          starts_at?: string
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocked_periods_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_periods_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_status_history: {
        Row: {
          booking_id: string
          changed_by: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["booking_status"] | null
          id: string
          metadata: NonNullable<Json>
          reason: string | null
          to_status: Database["public"]["Enums"]["booking_status"]
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["booking_status"] | null
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          to_status: Database["public"]["Enums"]["booking_status"]
        }
        Update: {
          booking_id?: string
          changed_by?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["booking_status"] | null
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          to_status?: Database["public"]["Enums"]["booking_status"]
        }
        Relationships: [
          {
            foreignKeyName: "booking_status_history_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_status_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          accepted_at: string | null
          booking_reference: string
          cancelled_at: string | null
          commission_amount_bdt: number | null
          commission_rate_snapshot: number | null
          completed_at: string | null
          confirmed_at: string | null
          created_at: string
          customer_id: string
          customer_notes: string | null
          id: string
          idempotency_key: string | null
          owner_id: string
          owner_payout_bdt: number | null
          owner_response_deadline_at: string | null
          payment_deadline_at: string | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          payment_verified_at: string | null
          price_snapshot_bdt: number
          rejection_reason: string | null
          session_date: string
          slot_end: string
          slot_range: unknown
          slot_start: string
          status: Database["public"]["Enums"]["booking_status"]
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          booking_reference: string
          cancelled_at?: string | null
          commission_amount_bdt?: number | null
          commission_rate_snapshot?: number | null
          completed_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          customer_id: string
          customer_notes?: string | null
          id?: string
          idempotency_key?: string | null
          owner_id: string
          owner_payout_bdt?: number | null
          owner_response_deadline_at?: string | null
          payment_deadline_at?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          payment_verified_at?: string | null
          price_snapshot_bdt: number
          rejection_reason?: string | null
          session_date: string
          slot_end: string
          slot_range?: never
          slot_start: string
          status?: Database["public"]["Enums"]["booking_status"]
          turf_id: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          booking_reference?: string
          cancelled_at?: string | null
          commission_amount_bdt?: number | null
          commission_rate_snapshot?: number | null
          completed_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          customer_id?: string
          customer_notes?: string | null
          id?: string
          idempotency_key?: string | null
          owner_id?: string
          owner_payout_bdt?: number | null
          owner_response_deadline_at?: string | null
          payment_deadline_at?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          payment_verified_at?: string | null
          price_snapshot_bdt?: number
          rejection_reason?: string | null
          session_date?: string
          slot_end?: string
          slot_range?: never
          slot_start?: string
          status?: Database["public"]["Enums"]["booking_status"]
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      cancellation_requests: {
        Row: {
          booking_id: string
          created_at: string
          id: string
          reason: string
          requested_by: string
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          id?: string
          reason: string
          requested_by: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          id?: string
          reason?: string
          requested_by?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cancellation_requests_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cancellation_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cancellation_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      collusion_signals: {
        Row: {
          blocked_period_id: string | null
          booking_id: string | null
          created_at: string
          customer_id: string | null
          details: NonNullable<Json>
          id: string
          owner_id: string
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          severity: string
          signal_type: string
          status: string
          turf_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_period_id?: string | null
          booking_id?: string | null
          created_at?: string
          customer_id?: string | null
          details?: NonNullable<Json>
          id?: string
          owner_id: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          severity?: string
          signal_type: string
          status?: string
          turf_id?: string | null
          updated_at?: string
        }
        Update: {
          blocked_period_id?: string | null
          booking_id?: string | null
          created_at?: string
          customer_id?: string | null
          details?: NonNullable<Json>
          id?: string
          owner_id?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          severity?: string
          signal_type?: string
          status?: string
          turf_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collusion_signals_blocked_period_id_fkey"
            columns: ["blocked_period_id"]
            isOneToOne: false
            referencedRelation: "blocked_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collusion_signals_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collusion_signals_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collusion_signals_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collusion_signals_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collusion_signals_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_ledger: {
        Row: {
          booking_id: string | null
          commission_amount_bdt: number
          commission_payment_id: string | null
          commission_rate: number
          created_at: string
          created_by: string | null
          eligible_booking_amount_bdt: number
          entry_type: Database["public"]["Enums"]["commission_entry_type"]
          id: string
          idempotency_key: string | null
          owner_id: string
          reason: string | null
          refund_request_id: string | null
          settlement_reference: string | null
          source_event: string | null
          statement_id: string | null
        }
        ComputedFields: never
        Insert: {
          booking_id?: string | null
          commission_amount_bdt: number
          commission_payment_id?: string | null
          commission_rate: number
          created_at?: string
          created_by?: string | null
          eligible_booking_amount_bdt: number
          entry_type: Database["public"]["Enums"]["commission_entry_type"]
          id?: string
          idempotency_key?: string | null
          owner_id: string
          reason?: string | null
          refund_request_id?: string | null
          settlement_reference?: string | null
          source_event?: string | null
          statement_id?: string | null
        }
        Update: {
          booking_id?: string | null
          commission_amount_bdt?: number
          commission_payment_id?: string | null
          commission_rate?: number
          created_at?: string
          created_by?: string | null
          eligible_booking_amount_bdt?: number
          entry_type?: Database["public"]["Enums"]["commission_entry_type"]
          id?: string
          idempotency_key?: string | null
          owner_id?: string
          reason?: string | null
          refund_request_id?: string | null
          settlement_reference?: string | null
          source_event?: string | null
          statement_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commission_ledger_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_ledger_commission_payment_id_fkey"
            columns: ["commission_payment_id"]
            isOneToOne: false
            referencedRelation: "commission_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_ledger_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_ledger_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_ledger_refund_request_id_fkey"
            columns: ["refund_request_id"]
            isOneToOne: false
            referencedRelation: "refund_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_ledger_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "commission_statements"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_payments: {
        Row: {
          amount_bdt: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          evidence_storage_path: string | null
          id: string
          idempotency_key: string | null
          normalized_tx_ref: string | null
          notes: string | null
          owner_id: string
          paid_at: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          statement_id: string | null
          status: string
          submitted_by: string
          transaction_reference: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_bdt: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          evidence_storage_path?: string | null
          id?: string
          idempotency_key?: string | null
          normalized_tx_ref?: never
          notes?: string | null
          owner_id: string
          paid_at?: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          statement_id?: string | null
          status?: string
          submitted_by: string
          transaction_reference?: string | null
          updated_at?: string
        }
        Update: {
          amount_bdt?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          evidence_storage_path?: string | null
          id?: string
          idempotency_key?: string | null
          normalized_tx_ref?: never
          notes?: string | null
          owner_id?: string
          paid_at?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          statement_id?: string | null
          status?: string
          submitted_by?: string
          transaction_reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_payments_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_reversed_by_fkey"
            columns: ["reversed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "commission_statements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_statements: {
        Row: {
          created_at: string
          due_at: string | null
          id: string
          issued_at: string | null
          outstanding_bdt: number
          owner_id: string
          period_end: string
          period_start: string
          statement_month: string
          status: string
          total_adjustments_bdt: number
          total_commission_bdt: number
          total_eligible_bookings_bdt: number
          total_settled_bdt: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_at?: string | null
          id?: string
          issued_at?: string | null
          outstanding_bdt?: number
          owner_id: string
          period_end: string
          period_start: string
          statement_month: string
          status?: string
          total_adjustments_bdt?: number
          total_commission_bdt?: number
          total_eligible_bookings_bdt?: number
          total_settled_bdt?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          due_at?: string | null
          id?: string
          issued_at?: string | null
          outstanding_bdt?: number
          owner_id?: string
          period_end?: string
          period_start?: string
          statement_month?: string
          status?: string
          total_adjustments_bdt?: number
          total_commission_bdt?: number
          total_eligible_bookings_bdt?: number
          total_settled_bdt?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_statements_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_payments: {
        Row: {
          amount_bdt: number
          booking_id: string
          created_at: string
          customer_id: string
          evidence_sha256: string | null
          evidence_storage_path: string | null
          fraud_flags: NonNullable<Json>
          fraud_risk_level: string
          id: string
          normalized_tx_ref: string | null
          owner_id: string
          paid_at: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          reconciled_at: string | null
          reconciled_by: string | null
          reconciliation_notes: string | null
          reconciliation_status: string
          rejection_reason: string | null
          status: Database["public"]["Enums"]["payment_status"]
          transaction_reference: string | null
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount_bdt: number
          booking_id: string
          created_at?: string
          customer_id: string
          evidence_sha256?: string | null
          evidence_storage_path?: string | null
          fraud_flags?: NonNullable<Json>
          fraud_risk_level?: string
          id?: string
          normalized_tx_ref?: never
          owner_id: string
          paid_at?: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          reconciled_at?: string | null
          reconciled_by?: string | null
          reconciliation_notes?: string | null
          reconciliation_status?: string
          rejection_reason?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          transaction_reference?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          amount_bdt?: number
          booking_id?: string
          created_at?: string
          customer_id?: string
          evidence_sha256?: string | null
          evidence_storage_path?: string | null
          fraud_flags?: NonNullable<Json>
          fraud_risk_level?: string
          id?: string
          normalized_tx_ref?: never
          owner_id?: string
          paid_at?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          reconciled_at?: string | null
          reconciled_by?: string | null
          reconciliation_notes?: string | null
          reconciliation_status?: string
          rejection_reason?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          transaction_reference?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_reconciled_by_fkey"
            columns: ["reconciled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_profiles: {
        Row: {
          created_at: string
          date_of_birth: string | null
          emergency_contact: string | null
          notification_preferences: NonNullable<Json>
          preferred_area: string | null
          preferred_city: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date_of_birth?: string | null
          emergency_contact?: string | null
          notification_preferences?: NonNullable<Json>
          preferred_area?: string | null
          preferred_city?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          date_of_birth?: string | null
          emergency_contact?: string | null
          notification_preferences?: NonNullable<Json>
          preferred_area?: string | null
          preferred_city?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      disputes: {
        Row: {
          against_user_id: string | null
          assigned_admin_id: string | null
          booking_id: string
          category: string
          created_at: string
          description: string
          evidence_storage_paths: string[]
          id: string
          internal_notes: string | null
          owner_response: string | null
          raised_by: string
          resolution: string | null
          resolution_evidence_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          against_user_id?: string | null
          assigned_admin_id?: string | null
          booking_id: string
          category?: string
          created_at?: string
          description: string
          evidence_storage_paths?: string[]
          id?: string
          internal_notes?: string | null
          owner_response?: string | null
          raised_by: string
          resolution?: string | null
          resolution_evidence_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          against_user_id?: string | null
          assigned_admin_id?: string | null
          booking_id?: string
          category?: string
          created_at?: string
          description?: string
          evidence_storage_paths?: string[]
          id?: string
          internal_notes?: string | null
          owner_response?: string | null
          raised_by?: string
          resolution?: string | null
          resolution_evidence_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disputes_against_user_id_fkey"
            columns: ["against_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disputes_assigned_admin_id_fkey"
            columns: ["assigned_admin_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disputes_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disputes_raised_by_fkey"
            columns: ["raised_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "disputes_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      dr_verification_logs: {
        Row: {
          conducted_by: string | null
          created_at: string
          financial_reconciliation_verified: boolean
          id: string
          measured_rpo_minutes: number | null
          measured_rto_minutes: number | null
          notes: string | null
          passed: boolean
          record_type: string
          restored_to_target: string | null
          row_counts: NonNullable<Json>
          sha256_checksum: string | null
          storage_path: string | null
          storage_recovery_verified: boolean
          target_rpo_minutes: number
          target_rto_minutes: number
        }
        ComputedFields: never
        Insert: {
          conducted_by?: string | null
          created_at?: string
          financial_reconciliation_verified?: boolean
          id?: string
          measured_rpo_minutes?: number | null
          measured_rto_minutes?: number | null
          notes?: string | null
          passed?: boolean
          record_type: string
          restored_to_target?: string | null
          row_counts?: NonNullable<Json>
          sha256_checksum?: string | null
          storage_path?: string | null
          storage_recovery_verified?: boolean
          target_rpo_minutes?: number
          target_rto_minutes?: number
        }
        Update: {
          conducted_by?: string | null
          created_at?: string
          financial_reconciliation_verified?: boolean
          id?: string
          measured_rpo_minutes?: number | null
          measured_rto_minutes?: number | null
          notes?: string | null
          passed?: boolean
          record_type?: string
          restored_to_target?: string | null
          row_counts?: NonNullable<Json>
          sha256_checksum?: string | null
          storage_path?: string | null
          storage_recovery_verified?: boolean
          target_rpo_minutes?: number
          target_rto_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "dr_verification_logs_conducted_by_fkey"
            columns: ["conducted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      favorites: {
        Row: {
          created_at: string
          customer_id: string
          id: string
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: string
          id?: string
          turf_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          id?: string
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favorites_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          action_url: string | null
          body: string
          channel: Database["public"]["Enums"]["notification_channel"]
          created_at: string
          delivery_status: string
          event_type: string
          id: string
          is_read: boolean
          metadata: NonNullable<Json>
          read_at: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_url?: string | null
          body: string
          channel?: Database["public"]["Enums"]["notification_channel"]
          created_at?: string
          delivery_status?: string
          event_type: string
          id?: string
          is_read?: boolean
          metadata?: NonNullable<Json>
          read_at?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          action_url?: string | null
          body?: string
          channel?: Database["public"]["Enums"]["notification_channel"]
          created_at?: string
          delivery_status?: string
          event_type?: string
          id?: string
          is_read?: boolean
          metadata?: NonNullable<Json>
          read_at?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_profiles: {
        Row: {
          agreement_accepted_by: string | null
          agreement_signed: boolean
          agreement_signed_at: string | null
          agreement_signed_ip: string | null
          agreement_version: string | null
          business_address: string | null
          business_doc_verified: boolean
          business_doc_verified_at: string | null
          business_name: string
          business_phone: string
          city: string
          created_at: string
          custom_commission_effective_from: string | null
          custom_commission_rate: number | null
          invited_at: string | null
          invited_by: string | null
          nid_number: string | null
          nid_verified: boolean
          nid_verified_at: string | null
          payout_account_verified: boolean
          payout_bank_details: Json | null
          payout_bkash_number: string | null
          payout_nagad_number: string | null
          payout_verified_at: string | null
          phone_verified: boolean
          phone_verified_at: string | null
          trade_license_number: string | null
          updated_at: string
          user_id: string
          venue_physically_verified: boolean
          venue_verification_method: string | null
          venue_verified_at: string | null
          verification_notes: string | null
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          agreement_accepted_by?: string | null
          agreement_signed?: boolean
          agreement_signed_at?: string | null
          agreement_signed_ip?: string | null
          agreement_version?: string | null
          business_address?: string | null
          business_doc_verified?: boolean
          business_doc_verified_at?: string | null
          business_name: string
          business_phone: string
          city?: string
          created_at?: string
          custom_commission_effective_from?: string | null
          custom_commission_rate?: number | null
          invited_at?: string | null
          invited_by?: string | null
          nid_number?: string | null
          nid_verified?: boolean
          nid_verified_at?: string | null
          payout_account_verified?: boolean
          payout_bank_details?: Json | null
          payout_bkash_number?: string | null
          payout_nagad_number?: string | null
          payout_verified_at?: string | null
          phone_verified?: boolean
          phone_verified_at?: string | null
          trade_license_number?: string | null
          updated_at?: string
          user_id: string
          venue_physically_verified?: boolean
          venue_verification_method?: string | null
          venue_verified_at?: string | null
          verification_notes?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          agreement_accepted_by?: string | null
          agreement_signed?: boolean
          agreement_signed_at?: string | null
          agreement_signed_ip?: string | null
          agreement_version?: string | null
          business_address?: string | null
          business_doc_verified?: boolean
          business_doc_verified_at?: string | null
          business_name?: string
          business_phone?: string
          city?: string
          created_at?: string
          custom_commission_effective_from?: string | null
          custom_commission_rate?: number | null
          invited_at?: string | null
          invited_by?: string | null
          nid_number?: string | null
          nid_verified?: boolean
          nid_verified_at?: string | null
          payout_account_verified?: boolean
          payout_bank_details?: Json | null
          payout_bkash_number?: string | null
          payout_nagad_number?: string | null
          payout_verified_at?: string | null
          phone_verified?: boolean
          phone_verified_at?: string | null
          trade_license_number?: string | null
          updated_at?: string
          user_id?: string
          venue_physically_verified?: boolean
          venue_verification_method?: string | null
          venue_verified_at?: string | null
          verification_notes?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "owner_profiles_agreement_accepted_by_fkey"
            columns: ["agreement_accepted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_profiles_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_profiles_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_verification_documents: {
        Row: {
          created_at: string
          document_type: string
          file_sha256: string
          file_size_bytes: number
          id: string
          mime_type: string
          owner_id: string
          review_notes: string | null
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          storage_path: string
          updated_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_type: string
          file_sha256: string
          file_size_bytes: number
          id?: string
          mime_type: string
          owner_id: string
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          storage_path: string
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          document_type?: string
          file_sha256?: string
          file_size_bytes?: number
          id?: string
          mime_type?: string
          owner_id?: string
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          storage_path?: string
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_verification_documents_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_verification_documents_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_verification_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_evidence_access_logs: {
        Row: {
          accessed_by: string
          actor_role: Database["public"]["Enums"]["user_role"]
          booking_id: string
          booking_status: Database["public"]["Enums"]["booking_status"]
          created_at: string
          id: string
          ip_address: string | null
          is_disputed: boolean
          payment_id: string
          signed_url_ttl_seconds: number
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          accessed_by: string
          actor_role: Database["public"]["Enums"]["user_role"]
          booking_id: string
          booking_status: Database["public"]["Enums"]["booking_status"]
          created_at?: string
          id?: string
          ip_address?: string | null
          is_disputed?: boolean
          payment_id: string
          signed_url_ttl_seconds: number
          user_agent?: string | null
        }
        Update: {
          accessed_by?: string
          actor_role?: Database["public"]["Enums"]["user_role"]
          booking_id?: string
          booking_status?: Database["public"]["Enums"]["booking_status"]
          created_at?: string
          id?: string
          ip_address?: string | null
          is_disputed?: boolean
          payment_id?: string
          signed_url_ttl_seconds?: number
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_evidence_access_logs_accessed_by_fkey"
            columns: ["accessed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_evidence_access_logs_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_evidence_access_logs_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "customer_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_verification_history: {
        Row: {
          acted_by: string | null
          action: string
          booking_id: string
          created_at: string
          customer_payment_id: string
          from_status: Database["public"]["Enums"]["payment_status"] | null
          id: string
          notes: string | null
          to_status: Database["public"]["Enums"]["payment_status"]
        }
        ComputedFields: never
        Insert: {
          acted_by?: string | null
          action: string
          booking_id: string
          created_at?: string
          customer_payment_id: string
          from_status?: Database["public"]["Enums"]["payment_status"] | null
          id?: string
          notes?: string | null
          to_status: Database["public"]["Enums"]["payment_status"]
        }
        Update: {
          acted_by?: string | null
          action?: string
          booking_id?: string
          created_at?: string
          customer_payment_id?: string
          from_status?: Database["public"]["Enums"]["payment_status"] | null
          id?: string
          notes?: string | null
          to_status?: Database["public"]["Enums"]["payment_status"]
        }
        Relationships: [
          {
            foreignKeyName: "payment_verification_history_acted_by_fkey"
            columns: ["acted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_verification_history_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_verification_history_customer_payment_id_fkey"
            columns: ["customer_payment_id"]
            isOneToOne: false
            referencedRelation: "customer_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          created_at: string
          description: string
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          created_at?: string
          description?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "platform_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      promotions: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          discount_percent: number
          id: string
          is_active: boolean
          max_discount_bdt: number | null
          title: string
          updated_at: string
          usage_count: number
          usage_limit: number | null
          valid_from: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percent: number
          id?: string
          is_active?: boolean
          max_discount_bdt?: number | null
          title: string
          updated_at?: string
          usage_count?: number
          usage_limit?: number | null
          valid_from?: string
          valid_until?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount_percent?: number
          id?: string
          is_active?: boolean
          max_discount_bdt?: number | null
          title?: string
          updated_at?: string
          usage_count?: number
          usage_limit?: number | null
          valid_from?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "promotions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      refund_requests: {
        Row: {
          amount_bdt: number
          booking_id: string
          cancellation_request_id: string | null
          created_at: string
          customer_id: string
          id: string
          reason: string
          resolution_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_bdt: number
          booking_id: string
          cancellation_request_id?: string | null
          created_at?: string
          customer_id: string
          id?: string
          reason: string
          resolution_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_bdt?: number
          booking_id?: string
          cancellation_request_id?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          reason?: string
          resolution_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "refund_requests_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_cancellation_request_id_fkey"
            columns: ["cancellation_request_id"]
            isOneToOne: false
            referencedRelation: "cancellation_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      review_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          review_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          review_id: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_reports_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          booking_id: string
          comment: string | null
          created_at: string
          customer_id: string
          id: string
          moderated_at: string | null
          moderated_by: string | null
          moderation_status: string
          owner_responded_at: string | null
          owner_response: string | null
          rating: number
          report_count: number
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          comment?: string | null
          created_at?: string
          customer_id: string
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_status?: string
          owner_responded_at?: string | null
          owner_response?: string | null
          rating: number
          report_count?: number
          turf_id: string
          updated_at?: string
        }
        Update: {
          booking_id?: string
          comment?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_status?: string
          owner_responded_at?: string | null
          owner_response?: string | null
          rating?: number
          report_count?: number
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reviews_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turf_approval_history: {
        Row: {
          acted_by: string
          created_at: string
          from_status:
            | Database["public"]["Enums"]["turf_approval_status"]
            | null
          id: string
          reason: string | null
          to_status: Database["public"]["Enums"]["turf_approval_status"]
          turf_id: string
        }
        ComputedFields: never
        Insert: {
          acted_by: string
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["turf_approval_status"]
            | null
          id?: string
          reason?: string | null
          to_status: Database["public"]["Enums"]["turf_approval_status"]
          turf_id: string
        }
        Update: {
          acted_by?: string
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["turf_approval_status"]
            | null
          id?: string
          reason?: string | null
          to_status?: Database["public"]["Enums"]["turf_approval_status"]
          turf_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "turf_approval_history_acted_by_fkey"
            columns: ["acted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turf_approval_history_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turf_busy_slots: {
        Row: {
          created_at: string
          ends_at: string
          expires_at: string | null
          id: string
          source_id: string
          source_type: string
          starts_at: string
          turf_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at: string
          expires_at?: string | null
          id?: string
          source_id: string
          source_type: string
          starts_at: string
          turf_id: string
        }
        Update: {
          created_at?: string
          ends_at?: string
          expires_at?: string | null
          id?: string
          source_id?: string
          source_type?: string
          starts_at?: string
          turf_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "turf_busy_slots_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turf_facilities: {
        Row: {
          created_at: string
          facility_key: string
          id: string
          label: string
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          facility_key: string
          id?: string
          label: string
          turf_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          facility_key?: string
          id?: string
          label?: string
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turf_facilities_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turf_images: {
        Row: {
          alt_text: string | null
          created_at: string
          id: string
          is_primary: boolean
          public_url: string
          sort_order: number
          storage_path: string
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          public_url: string
          sort_order?: number
          storage_path: string
          turf_id: string
          updated_at?: string
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          public_url?: string
          sort_order?: number
          storage_path?: string
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turf_images_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turf_operating_hours: {
        Row: {
          close_time: string
          created_at: string
          day_of_week: number
          id: string
          is_closed: boolean
          open_time: string
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          close_time: string
          created_at?: string
          day_of_week: number
          id?: string
          is_closed?: boolean
          open_time: string
          turf_id: string
          updated_at?: string
        }
        Update: {
          close_time?: string
          created_at?: string
          day_of_week?: number
          id?: string
          is_closed?: boolean
          open_time?: string
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turf_operating_hours_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turf_slots: {
        Row: {
          created_at: string
          day_of_week: number | null
          end_time: string
          id: string
          is_active: boolean
          label: string | null
          price_bdt: number
          start_time: string
          turf_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_of_week?: number | null
          end_time: string
          id?: string
          is_active?: boolean
          label?: string | null
          price_bdt: number
          start_time: string
          turf_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          day_of_week?: number | null
          end_time?: string
          id?: string
          is_active?: boolean
          label?: string | null
          price_bdt?: number
          start_time?: string
          turf_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turf_slots_turf_id_fkey"
            columns: ["turf_id"]
            isOneToOne: false
            referencedRelation: "turfs"
            referencedColumns: ["id"]
          },
        ]
      }
      turfs: {
        Row: {
          address: string
          approval_status: Database["public"]["Enums"]["turf_approval_status"]
          approved_at: string | null
          approved_by: string | null
          area: string
          average_rating: number
          base_price_bdt: number
          city: string
          contact_phone: string | null
          created_at: string
          description: string
          dimensions: string | null
          id: string
          is_active: boolean
          is_featured: boolean
          latitude: number
          longitude: number
          name: string
          owner_id: string
          rejection_reason: string | null
          review_count: number
          rules: string | null
          slot_duration_minutes: number
          slug: string
          turf_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          approval_status?: Database["public"]["Enums"]["turf_approval_status"]
          approved_at?: string | null
          approved_by?: string | null
          area: string
          average_rating?: number
          base_price_bdt: number
          city?: string
          contact_phone?: string | null
          created_at?: string
          description: string
          dimensions?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          latitude: number
          longitude: number
          name: string
          owner_id: string
          rejection_reason?: string | null
          review_count?: number
          rules?: string | null
          slot_duration_minutes?: number
          slug: string
          turf_type?: string | null
          updated_at?: string
        }
        Update: {
          address?: string
          approval_status?: Database["public"]["Enums"]["turf_approval_status"]
          approved_at?: string | null
          approved_by?: string | null
          area?: string
          average_rating?: number
          base_price_bdt?: number
          city?: string
          contact_phone?: string | null
          created_at?: string
          description?: string
          dimensions?: string | null
          id?: string
          is_active?: boolean
          is_featured?: boolean
          latitude?: number
          longitude?: number
          name?: string
          owner_id?: string
          rejection_reason?: string | null
          review_count?: number
          rules?: string | null
          slot_duration_minutes?: number
          slug?: string
          turf_type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turfs_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turfs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          phone: string | null
          role: Database["public"]["Enums"]["user_role"]
          status: Database["public"]["Enums"]["account_status"]
          suspended_at: string | null
          suspended_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          full_name: string
          id: string
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["account_status"]
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          status?: Database["public"]["Enums"]["account_status"]
          suspended_at?: string | null
          suspended_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      engine_admin_analytics_summary: {
        Args: {
          p_basis: string
          p_end_exclusive_utc: string
          p_from_date: string
          p_start_utc: string
          p_to_date: string
          p_today_dhaka_date: string
          p_today_end_exclusive_utc: string
          p_today_start_utc: string
        }
        Returns: Json
      }
      engine_admin_confirm_commission_payment: {
        Args: {
          p_admin_id: string
          p_commission_payment_id: string
          p_decision: string
          p_notes?: string
        }
        Returns: {
          commission_payment_id: string
          ledger_id: string
          status: string
        }[]
      }
      engine_admin_decide_refund_request: {
        Args: {
          p_admin_id: string
          p_decision: string
          p_refund_request_id: string
          p_resolution_notes: string
        }
        Returns: {
          refund_request_id: string
          status: string
        }[]
      }
      engine_admin_moderate_review: {
        Args: {
          p_admin_id: string
          p_moderation_status: string
          p_review_id: string
        }
        Returns: {
          moderation_status: string
          review_id: string
        }[]
      }
      engine_admin_owner_integrity_report: {
        Args: { p_days?: number }
        Returns: Json
      }
      engine_admin_reconcile_payment: {
        Args: {
          p_admin_id: string
          p_notes: string
          p_payment_id: string
          p_reconciliation_status: string
        }
        Returns: {
          payment_id: string
          reconciled_at: string
          reconciliation_status: string
        }[]
      }
      engine_admin_recover_late_payment: {
        Args: { p_admin_id: string; p_payment_id: string; p_reason: string }
        Returns: {
          booking_id: string
          booking_status: Database["public"]["Enums"]["booking_status"]
          commission_amount_bdt: number
          commission_rate_snapshot: number
          payment_id: string
          payment_status: Database["public"]["Enums"]["payment_status"]
        }[]
      }
      engine_admin_resolve_dispute: {
        Args: {
          p_admin_id: string
          p_dispute_id: string
          p_internal_notes?: string
          p_resolution?: string
          p_status: string
        }
        Returns: {
          dispute_id: string
          status: string
        }[]
      }
      engine_admin_reverse_commission_payment: {
        Args: {
          p_admin_id: string
          p_commission_payment_id: string
          p_reason: string
        }
        Returns: {
          commission_payment_id: string
          ledger_id: string
          status: string
        }[]
      }
      engine_check_rate_limit: {
        Args: {
          p_bucket_key: string
          p_limit: number
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          remaining: number
          retry_after_seconds: number
        }[]
      }
      engine_commission_dashboard_summary: {
        Args: { p_owner_id?: string }
        Returns: Json
      }
      engine_create_admin_approval_request: {
        Args: {
          p_action_type: string
          p_actor_id: string
          p_payload: Json
          p_reason: string
          p_target_user_id: string
        }
        Returns: {
          auto_executed: boolean
          request_id: string
          status: string
          target_email: string
        }[]
      }
      engine_create_booking_request: {
        Args: {
          p_customer_id: string
          p_customer_notes?: string
          p_idempotency_key: string
          p_session_date: string
          p_slot_end: string
          p_slot_start: string
          p_turf_id: string
        }
        Returns: {
          booking_id: string
          booking_reference: string
          owner_response_deadline_at: string
          price_snapshot_bdt: number
          status: Database["public"]["Enums"]["booking_status"]
          was_idempotent_replay: boolean
        }[]
      }
      engine_customer_cancel_booking: {
        Args: { p_booking_id: string; p_customer_id: string; p_reason: string }
        Returns: {
          booking_id: string
          booking_reference: string
          cancellation_request_id: string
          status: Database["public"]["Enums"]["booking_status"]
        }[]
      }
      engine_decide_admin_approval_request: {
        Args: {
          p_approver_id: string
          p_decision: string
          p_notes?: string
          p_request_id: string
        }
        Returns: {
          action_type: string
          request_id: string
          status: string
          target_email: string
          target_user_id: string
        }[]
      }
      engine_decide_cancellation: {
        Args: {
          p_actor_id: string
          p_actor_role: Database["public"]["Enums"]["user_role"]
          p_cancellation_request_id: string
          p_decision: string
          p_notes?: string
        }
        Returns: {
          booking_id: string
          booking_status: Database["public"]["Enums"]["booking_status"]
          cancellation_status: string
        }[]
      }
      engine_expire_overdue_bookings: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      engine_generate_monthly_commission_statements: {
        Args: { p_admin_id: string; p_statement_month: string }
        Returns: {
          outstanding_bdt: number
          owner_id: string
          statement_id: string
          statement_month: string
          status: string
          total_commission_bdt: number
          total_settled_bdt: number
        }[]
      }
      engine_mark_booking_completed: {
        Args: {
          p_actor_id: string
          p_actor_role: Database["public"]["Enums"]["user_role"]
          p_booking_id: string
        }
        Returns: {
          booking_id: string
          status: Database["public"]["Enums"]["booking_status"]
        }[]
      }
      engine_mark_booking_no_show: {
        Args: {
          p_actor_id: string
          p_actor_role: Database["public"]["Enums"]["user_role"]
          p_booking_id: string
          p_reason?: string
        }
        Returns: {
          booking_id: string
          booking_reference: string
          customer_id: string
          status: Database["public"]["Enums"]["booking_status"]
        }[]
      }
      engine_open_dispute: {
        Args: {
          p_booking_id: string
          p_category?: string
          p_customer_id: string
          p_description: string
          p_subject: string
        }
        Returns: {
          dispute_id: string
          status: string
        }[]
      }
      engine_owner_respond_booking: {
        Args: {
          p_booking_id: string
          p_decision: string
          p_owner_id: string
          p_reason?: string
        }
        Returns: {
          booking_id: string
          booking_reference: string
          payment_deadline_at: string
          status: Database["public"]["Enums"]["booking_status"]
        }[]
      }
      engine_owner_respond_dispute: {
        Args: {
          p_dispute_id: string
          p_owner_id: string
          p_owner_response: string
        }
        Returns: {
          dispute_id: string
          status: string
        }[]
      }
      engine_owner_respond_review: {
        Args: { p_owner_id: string; p_response: string; p_review_id: string }
        Returns: {
          owner_responded_at: string
          review_id: string
        }[]
      }
      engine_owner_submit_commission_payment: {
        Args: {
          p_amount_bdt: number
          p_idempotency_key?: string
          p_notes?: string
          p_owner_id: string
          p_payment_method: Database["public"]["Enums"]["payment_method"]
          p_statement_id?: string
          p_transaction_reference: string
        }
        Returns: {
          commission_payment_id: string
          status: string
          was_idempotent_replay: boolean
        }[]
      }
      engine_owner_verify_payment: {
        Args: {
          p_action: string
          p_actor_id: string
          p_actor_role: Database["public"]["Enums"]["user_role"]
          p_notes?: string
          p_payment_id: string
        }
        Returns: {
          booking_id: string
          booking_status: Database["public"]["Enums"]["booking_status"]
          commission_amount_bdt: number
          commission_rate_snapshot: number
          payment_id: string
          payment_status: Database["public"]["Enums"]["payment_status"]
        }[]
      }
      engine_record_commission_adjustment: {
        Args: {
          p_admin_id: string
          p_amount_bdt: number
          p_booking_id?: string
          p_entry_type: Database["public"]["Enums"]["commission_entry_type"]
          p_idempotency_key?: string
          p_owner_id: string
          p_reason: string
          p_statement_id?: string
        }
        Returns: {
          commission_amount_bdt: number
          entry_type: Database["public"]["Enums"]["commission_entry_type"]
          ledger_id: string
          owner_id: string
          was_idempotent_replay: boolean
        }[]
      }
      engine_report_review: {
        Args: { p_reason: string; p_reporter_id: string; p_review_id: string }
        Returns: {
          moderation_status: string
          report_count: number
          review_id: string
        }[]
      }
      engine_send_upcoming_booking_reminders: {
        Args: { p_window_minutes?: number }
        Returns: {
          booking_id: string
          booking_reference: string
          customer_email: string
          customer_id: string
          customer_phone: string
          owner_id: string
          slot_start: string
          turf_name: string
        }[]
      }
      engine_submit_customer_payment: {
        Args: {
          p_amount_bdt: number
          p_booking_id: string
          p_customer_id: string
          p_evidence_sha256?: string
          p_evidence_storage_path?: string
          p_paid_at?: string
          p_payment_method: Database["public"]["Enums"]["payment_method"]
          p_transaction_reference?: string
        }
        Returns: {
          booking_id: string
          booking_status: Database["public"]["Enums"]["booking_status"]
          fraud_flags: Json
          fraud_risk_level: string
          payment_id: string
          payment_status: Database["public"]["Enums"]["payment_status"]
        }[]
      }
      engine_submit_refund_request: {
        Args: {
          p_amount_bdt: number
          p_booking_id: string
          p_customer_id: string
          p_reason: string
        }
        Returns: {
          refund_request_id: string
          status: string
        }[]
      }
      engine_submit_review: {
        Args: {
          p_booking_id: string
          p_comment?: string
          p_customer_id: string
          p_rating: number
        }
        Returns: {
          moderation_status: string
          rating: number
          review_id: string
          turf_id: string
        }[]
      }
    }
    Enums: {
      account_status: "active" | "suspended" | "pending_verification"
      booking_status:
        | "pending_owner_approval"
        | "accepted_awaiting_payment"
        | "payment_verification_pending"
        | "confirmed"
        | "completed"
        | "rejected"
        | "expired"
        | "cancellation_requested"
        | "cancelled"
        | "disputed"
        | "no_show"
      commission_entry_type:
        | "accrual"
        | "adjustment"
        | "reversal"
        | "settlement"
      notification_channel: "in_app" | "email" | "sms"
      payment_method:
        | "bkash"
        | "nagad"
        | "bank_transfer"
        | "cash_at_venue"
        | "other"
      payment_status:
        | "not_submitted"
        | "evidence_submitted"
        | "verification_pending"
        | "verified"
        | "rejected"
        | "refunded"
        | "cash_pending"
        | "cash_received"
      turf_approval_status:
        | "draft"
        | "pending_review"
        | "approved"
        | "rejected"
        | "suspended"
      user_role: "customer" | "owner" | "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_status: ["active", "suspended", "pending_verification"],
      booking_status: [
        "pending_owner_approval",
        "accepted_awaiting_payment",
        "payment_verification_pending",
        "confirmed",
        "completed",
        "rejected",
        "expired",
        "cancellation_requested",
        "cancelled",
        "disputed",
        "no_show",
      ],
      commission_entry_type: [
        "accrual",
        "adjustment",
        "reversal",
        "settlement",
      ],
      notification_channel: ["in_app", "email", "sms"],
      payment_method: [
        "bkash",
        "nagad",
        "bank_transfer",
        "cash_at_venue",
        "other",
      ],
      payment_status: [
        "not_submitted",
        "evidence_submitted",
        "verification_pending",
        "verified",
        "rejected",
        "refunded",
        "cash_pending",
        "cash_received",
      ],
      turf_approval_status: [
        "draft",
        "pending_review",
        "approved",
        "rejected",
        "suspended",
      ],
      user_role: ["customer", "owner", "admin"],
    },
  },
} as const
