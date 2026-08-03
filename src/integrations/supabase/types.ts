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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      affiliate_clicks: {
        Row: {
          affiliate_id: string | null
          code: string
          country: string | null
          created_at: string
          id: string
          ip_hash: string | null
          referer: string | null
          user_agent: string | null
        }
        Insert: {
          affiliate_id?: string | null
          code: string
          country?: string | null
          created_at?: string
          id?: string
          ip_hash?: string | null
          referer?: string | null
          user_agent?: string | null
        }
        Update: {
          affiliate_id?: string | null
          code?: string
          country?: string | null
          created_at?: string
          id?: string
          ip_hash?: string | null
          referer?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_clicks_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_referrals: {
        Row: {
          affiliate_id: string
          code: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          affiliate_id: string
          code: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          affiliate_id?: string
          code?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_referrals_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_withdrawals: {
        Row: {
          account_name: string
          account_number: string
          admin_note: string | null
          affiliate_id: string
          amount_kobo: number
          bank_name: string
          created_at: string
          id: string
          processed_at: string | null
          processed_by: string | null
          status: Database["public"]["Enums"]["affiliate_withdrawal_status"]
          transaction_ref: string | null
          updated_at: string
        }
        Insert: {
          account_name: string
          account_number: string
          admin_note?: string | null
          affiliate_id: string
          amount_kobo: number
          bank_name: string
          created_at?: string
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          status?: Database["public"]["Enums"]["affiliate_withdrawal_status"]
          transaction_ref?: string | null
          updated_at?: string
        }
        Update: {
          account_name?: string
          account_number?: string
          admin_note?: string | null
          affiliate_id?: string
          amount_kobo?: number
          bank_name?: string
          created_at?: string
          id?: string
          processed_at?: string | null
          processed_by?: string | null
          status?: Database["public"]["Enums"]["affiliate_withdrawal_status"]
          transaction_ref?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_withdrawals_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliates: {
        Row: {
          account_name: string | null
          account_number: string | null
          application_notes: string | null
          audience_size: string | null
          bank_name: string | null
          code: string
          commission_pct: number
          created_at: string
          denied_reason: string | null
          email: string
          full_name: string
          id: string
          social_handle: string | null
          status: Database["public"]["Enums"]["affiliate_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          account_name?: string | null
          account_number?: string | null
          application_notes?: string | null
          audience_size?: string | null
          bank_name?: string | null
          code: string
          commission_pct?: number
          created_at?: string
          denied_reason?: string | null
          email: string
          full_name: string
          id?: string
          social_handle?: string | null
          status?: Database["public"]["Enums"]["affiliate_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          account_name?: string | null
          account_number?: string | null
          application_notes?: string | null
          audience_size?: string | null
          bank_name?: string | null
          code?: string
          commission_pct?: number
          created_at?: string
          denied_reason?: string | null
          email?: string
          full_name?: string
          id?: string
          social_handle?: string | null
          status?: Database["public"]["Enums"]["affiliate_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      app_config: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: Json | null
          id: string
          target_id: string | null
          target_table: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          target_id?: string | null
          target_table?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          target_id?: string | null
          target_table?: string | null
        }
        Relationships: []
      }
      bank_accounts: {
        Row: {
          account_name: string
          account_number: string
          bank_code: string
          bank_name: string
          created_at: string
          id: string
          is_default: boolean
          recipient_code: string | null
          user_id: string
          verified_at: string
        }
        Insert: {
          account_name: string
          account_number: string
          bank_code: string
          bank_name: string
          created_at?: string
          id?: string
          is_default?: boolean
          recipient_code?: string | null
          user_id: string
          verified_at?: string
        }
        Update: {
          account_name?: string
          account_number?: string
          bank_code?: string
          bank_name?: string
          created_at?: string
          id?: string
          is_default?: boolean
          recipient_code?: string | null
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      commission_ledger: {
        Row: {
          affiliate_id: string
          commission_kobo: number
          commission_pct_snapshot: number
          created_at: string
          id: string
          match_id: string | null
          platform_revenue_kobo: number
          referred_user_id: string
        }
        Insert: {
          affiliate_id: string
          commission_kobo: number
          commission_pct_snapshot: number
          created_at?: string
          id?: string
          match_id?: string | null
          platform_revenue_kobo: number
          referred_user_id: string
        }
        Update: {
          affiliate_id?: string
          commission_kobo?: number
          commission_pct_snapshot?: number
          created_at?: string
          id?: string
          match_id?: string | null
          platform_revenue_kobo?: number
          referred_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_ledger_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_ledger_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_heartbeat: {
        Row: {
          job: string
          last_result: Json | null
          last_run_at: string
        }
        Insert: {
          job: string
          last_result?: Json | null
          last_run_at?: string
        }
        Update: {
          job?: string
          last_result?: Json | null
          last_run_at?: string
        }
        Relationships: []
      }
      disputes: {
        Row: {
          admin_note: string | null
          created_at: string
          evidence: string | null
          id: string
          match_id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          resolver_id: string | null
          status: Database["public"]["Enums"]["dispute_status"]
          updated_at: string
        }
        Insert: {
          admin_note?: string | null
          created_at?: string
          evidence?: string | null
          id?: string
          match_id: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          resolver_id?: string | null
          status?: Database["public"]["Enums"]["dispute_status"]
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          evidence?: string | null
          id?: string
          match_id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          resolver_id?: string | null
          status?: Database["public"]["Enums"]["dispute_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "disputes_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      error_log: {
        Row: {
          created_at: string
          id: number
          message: string
          meta: Json | null
          route: string | null
          source: string
          stack: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: number
          message: string
          meta?: Json | null
          route?: string | null
          source: string
          stack?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          message?: string
          meta?: Json | null
          route?: string | null
          source?: string
          stack?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      idempotency_keys: {
        Row: {
          created_at: string
          key: string
          purpose: string
          result: Json | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          key: string
          purpose: string
          result?: Json | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          key?: string
          purpose?: string
          result?: Json | null
          user_id?: string | null
        }
        Relationships: []
      }
      kyc_verifications: {
        Row: {
          bvn_hash: string
          bvn_last4: string | null
          created_at: string
          dob: string | null
          first_name: string | null
          id: string
          last_name: string | null
          meta: Json
          provider: string
          provider_ref: string | null
          status: string
          user_id: string
          verified_at: string | null
        }
        Insert: {
          bvn_hash: string
          bvn_last4?: string | null
          created_at?: string
          dob?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          meta?: Json
          provider?: string
          provider_ref?: string | null
          status?: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          bvn_hash?: string
          bvn_last4?: string | null
          created_at?: string
          dob?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          meta?: Json
          provider?: string
          provider_ref?: string | null
          status?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      match_events: {
        Row: {
          actor_id: string | null
          created_at: string
          details: Json | null
          event: string
          id: number
          match_id: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          event: string
          id?: number
          match_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: Json | null
          event?: string
          id?: number
          match_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_secrets: {
        Row: {
          created_at: string
          host_inputs: Json | null
          match_id: string
          opponent_inputs: Json | null
          server_seed: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          host_inputs?: Json | null
          match_id: string
          opponent_inputs?: Json | null
          server_seed: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          host_inputs?: Json | null
          match_id?: string
          opponent_inputs?: Json | null
          server_seed?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_secrets_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          completed_at: string | null
          created_at: string
          host_id: string
          host_score: number | null
          host_submitted_at: string | null
          id: string
          opponent_id: string | null
          opponent_score: number | null
          opponent_submitted_at: string | null
          stake_kobo: number
          started_at: string | null
          status: Database["public"]["Enums"]["match_status"]
          visibility: Database["public"]["Enums"]["match_visibility"]
          winner_id: string | null
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          host_id: string
          host_score?: number | null
          host_submitted_at?: string | null
          id: string
          opponent_id?: string | null
          opponent_score?: number | null
          opponent_submitted_at?: string | null
          stake_kobo: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["match_status"]
          visibility?: Database["public"]["Enums"]["match_visibility"]
          winner_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          host_id?: string
          host_score?: number | null
          host_submitted_at?: string | null
          id?: string
          opponent_id?: string | null
          opponent_score?: number | null
          opponent_submitted_at?: string | null
          stake_kobo?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["match_status"]
          visibility?: Database["public"]["Enums"]["match_visibility"]
          winner_id?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          read: boolean
          title: string
          user_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          read?: boolean
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          read?: boolean
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_intents: {
        Row: {
          amount_kobo: number
          created_at: string
          id: string
          meta: Json
          provider: string
          provider_ref: string | null
          status: Database["public"]["Enums"]["payment_intent_status"]
          type: Database["public"]["Enums"]["payment_intent_type"]
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_kobo: number
          created_at?: string
          id?: string
          meta?: Json
          provider?: string
          provider_ref?: string | null
          status?: Database["public"]["Enums"]["payment_intent_status"]
          type: Database["public"]["Enums"]["payment_intent_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_kobo?: number
          created_at?: string
          id?: string
          meta?: Json
          provider?: string
          provider_ref?: string | null
          status?: Database["public"]["Enums"]["payment_intent_status"]
          type?: Database["public"]["Enums"]["payment_intent_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_seed: string
          created_at: string
          deleted_at: string | null
          dob: string | null
          email: string | null
          full_name: string | null
          id: string
          is_suspended: boolean
          kyc_status: string
          phone: string | null
          referred_by_affiliate_id: string | null
          referred_by_code: string | null
          suspended_reason: string | null
          updated_at: string
          username: string
        }
        Insert: {
          avatar_seed: string
          created_at?: string
          deleted_at?: string | null
          dob?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          is_suspended?: boolean
          kyc_status?: string
          phone?: string | null
          referred_by_affiliate_id?: string | null
          referred_by_code?: string | null
          suspended_reason?: string | null
          updated_at?: string
          username: string
        }
        Update: {
          avatar_seed?: string
          created_at?: string
          deleted_at?: string | null
          dob?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          is_suspended?: boolean
          kyc_status?: string
          phone?: string | null
          referred_by_affiliate_id?: string | null
          referred_by_code?: string | null
          suspended_reason?: string | null
          updated_at?: string
          username?: string
        }
        Relationships: []
      }
      rate_limit_hits: {
        Row: {
          bucket: string
          hit_at: string
          id: number
          user_id: string
        }
        Insert: {
          bucket: string
          hit_at?: string
          id?: number
          user_id: string
        }
        Update: {
          bucket?: string
          hit_at?: string
          id?: number
          user_id?: string
        }
        Relationships: []
      }
      support_tickets: {
        Row: {
          admin_response: string | null
          category: string
          created_at: string
          id: string
          message: string
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_response?: string | null
          category: string
          created_at?: string
          id?: string
          message: string
          status?: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_response?: string | null
          category?: string
          created_at?: string
          id?: string
          message?: string
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount_kobo: number
          created_at: string
          id: string
          match_id: string | null
          note: string | null
          payment_intent_id: string | null
          status: Database["public"]["Enums"]["tx_status"]
          type: Database["public"]["Enums"]["tx_type"]
          user_id: string
        }
        Insert: {
          amount_kobo: number
          created_at?: string
          id?: string
          match_id?: string | null
          note?: string | null
          payment_intent_id?: string | null
          status?: Database["public"]["Enums"]["tx_status"]
          type: Database["public"]["Enums"]["tx_type"]
          user_id: string
        }
        Update: {
          amount_kobo?: number
          created_at?: string
          id?: string
          match_id?: string | null
          note?: string | null
          payment_intent_id?: string | null
          status?: Database["public"]["Enums"]["tx_status"]
          type?: Database["public"]["Enums"]["tx_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      user_consents: {
        Row: {
          accepted_at: string
          age_confirmed: boolean
          id: string
          ip: string | null
          privacy_version: string
          responsible_gaming_ack: boolean
          tos_version: string
          user_id: string
        }
        Insert: {
          accepted_at?: string
          age_confirmed: boolean
          id?: string
          ip?: string | null
          privacy_version: string
          responsible_gaming_ack?: boolean
          tos_version: string
          user_id: string
        }
        Update: {
          accepted_at?: string
          age_confirmed?: boolean
          id?: string
          ip?: string | null
          privacy_version?: string
          responsible_gaming_ack?: boolean
          tos_version?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_stats: {
        Row: {
          losses: number
          total_winnings_kobo: number
          updated_at: string
          user_id: string
          win_streak: number
          wins: number
        }
        Insert: {
          losses?: number
          total_winnings_kobo?: number
          updated_at?: string
          user_id: string
          win_streak?: number
          wins?: number
        }
        Update: {
          losses?: number
          total_winnings_kobo?: number
          updated_at?: string
          user_id?: string
          win_streak?: number
          wins?: number
        }
        Relationships: []
      }
      wallets: {
        Row: {
          balance_kobo: number
          updated_at: string
          user_id: string
        }
        Insert: {
          balance_kobo?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance_kobo?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      withdrawal_requests: {
        Row: {
          account_name: string | null
          account_number: string | null
          admin_note: string | null
          amount_kobo: number
          bank_code: string | null
          bank_name: string | null
          created_at: string
          id: string
          payment_intent_id: string | null
          recipient_code: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          transfer_code: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          account_name?: string | null
          account_number?: string | null
          admin_note?: string | null
          amount_kobo: number
          bank_code?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          payment_intent_id?: string | null
          recipient_code?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          transfer_code?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_name?: string | null
          account_number?: string | null
          admin_note?: string | null
          amount_kobo?: number
          bank_code?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          payment_intent_id?: string | null
          recipient_code?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          transfer_code?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "withdrawal_requests_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      affiliate_process_withdrawal: {
        Args: { _approve: boolean; _note: string; _ref?: string; _wid: string }
        Returns: undefined
      }
      affiliate_record_click: {
        Args: { _code: string; _ip_hash: string; _ref: string; _ua: string }
        Returns: undefined
      }
      affiliate_request_withdrawal: {
        Args: { _amount: number }
        Returns: string
      }
      claim_first_admin: { Args: never; Returns: boolean }
      claim_support_admin: { Args: never; Returns: boolean }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      email_queue_dispatch: { Args: never; Returns: undefined }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      match_auto_cancel_stale: { Args: never; Returns: number }
      match_cancel: { Args: { _mid: string; _uid: string }; Returns: string }
      match_create: {
        Args: {
          _id: string
          _seed: string
          _stake: number
          _uid: string
          _vis: string
        }
        Returns: string
      }
      match_finalize: {
        Args: { _host_ticks: number; _mid: string; _opp_ticks: number }
        Returns: undefined
      }
      match_join: { Args: { _mid: string; _uid: string }; Returns: string }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      rate_limit_check: {
        Args: {
          _bucket: string
          _max: number
          _uid: string
          _window_secs: number
        }
        Returns: undefined
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      user_set_suspended: {
        Args: {
          _admin: string
          _reason: string
          _suspend: boolean
          _uid: string
        }
        Returns: undefined
      }
      wallet_admin_adjust: {
        Args: { _admin: string; _delta: number; _reason: string; _uid: string }
        Returns: number
      }
      wallet_credit_locked: {
        Args: { _amount: number; _uid: string }
        Returns: number
      }
      wallet_debit_locked: {
        Args: { _amount: number; _uid: string }
        Returns: number
      }
    }
    Enums: {
      affiliate_status: "pending" | "active" | "suspended" | "rejected"
      affiliate_withdrawal_status: "pending" | "approved" | "rejected" | "paid"
      app_role: "admin" | "moderator" | "user"
      dispute_status: "pending" | "upheld" | "rejected" | "refunded"
      match_status: "open" | "ready" | "live" | "completed" | "cancelled"
      match_visibility: "public" | "private"
      payment_intent_status: "pending" | "success" | "failed" | "reversed"
      payment_intent_type: "deposit" | "withdraw"
      tx_status: "pending" | "completed" | "failed"
      tx_type: "deposit" | "withdraw" | "stake" | "prize" | "fee" | "refund"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      affiliate_status: ["pending", "active", "suspended", "rejected"],
      affiliate_withdrawal_status: ["pending", "approved", "rejected", "paid"],
      app_role: ["admin", "moderator", "user"],
      dispute_status: ["pending", "upheld", "rejected", "refunded"],
      match_status: ["open", "ready", "live", "completed", "cancelled"],
      match_visibility: ["public", "private"],
      payment_intent_status: ["pending", "success", "failed", "reversed"],
      payment_intent_type: ["deposit", "withdraw"],
      tx_status: ["pending", "completed", "failed"],
      tx_type: ["deposit", "withdraw", "stake", "prize", "fee", "refund"],
    },
  },
} as const
