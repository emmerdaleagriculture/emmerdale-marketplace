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
      admin_messages: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          kind: string | null
          link: string | null
          read_at: string | null
          sender: string
          submission_id: string | null
          user_id: string
        }
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          kind?: string | null
          link?: string | null
          read_at?: string | null
          sender: string
          submission_id?: string | null
          user_id: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          kind?: string | null
          link?: string | null
          read_at?: string | null
          sender?: string
          submission_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      bank_detail_changes: {
        Row: {
          contractor_id: string
          created_at: string
          hold_until: string | null
          id: string
          ip: string | null
          new_last4: string
          old_last4: string | null
          user_agent: string | null
        }
        Insert: {
          contractor_id: string
          created_at?: string
          hold_until?: string | null
          id?: string
          ip?: string | null
          new_last4: string
          old_last4?: string | null
          user_agent?: string | null
        }
        Update: {
          contractor_id?: string
          created_at?: string
          hold_until?: string | null
          id?: string
          ip?: string | null
          new_last4?: string
          old_last4?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      bank_detail_codes: {
        Row: {
          account_name: string
          account_number: string
          attempts: number
          code_hash: string
          contractor_id: string
          created_at: string
          expires_at: string
          sort_code: string
        }
        Insert: {
          account_name: string
          account_number: string
          attempts?: number
          code_hash: string
          contractor_id: string
          created_at?: string
          expires_at: string
          sort_code: string
        }
        Update: {
          account_name?: string
          account_number?: string
          attempts?: number
          code_hash?: string
          contractor_id?: string
          created_at?: string
          expires_at?: string
          sort_code?: string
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
      apple_tokens: {
        Row: {
          client_id: string
          created_at: string
          refresh_token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          refresh_token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          refresh_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      client_quote_passes: {
        Row: {
          client_quote_id: string
          contractor_id: string
          created_at: string
          reason: string
          submission_id: string
          undone_at: string | null
        }
        Insert: {
          client_quote_id: string
          contractor_id: string
          created_at?: string
          reason: string
          submission_id: string
          undone_at?: string | null
        }
        Update: {
          client_quote_id?: string
          contractor_id?: string
          created_at?: string
          reason?: string
          submission_id?: string
          undone_at?: string | null
        }
        Relationships: []
      }
      client_quotes: {
        Row: {
          premium: boolean
          client_price_pence: number
          client_rate_minimum_pence: number | null
          client_rate_value_pence: number | null
          contractor_display_label: string
          contractor_id: string
          contractor_note: string | null
          contractor_quote_id: string
          contractor_rating_avg: number | null
          fee_absorbs_card: boolean | null
          fee_floor_pence: number | null
          fee_cap_pence: number | null
          fee_bales: number | null
          contractor_rating_count: number
          contractor_real_name: string | null
          created_at: string
          distance_miles: number | null
          id: string
          markup_rate: number
          price_basis: string
          site_visit_required: boolean
          status: string
          submission_id: string
          unit_label: string | null
          unit_quantity: number | null
          valid_until: string
          withdrawn_at: string | null
          viewed_at: string | null
        }
        Insert: {
          premium?: boolean
          client_price_pence: number
          client_rate_minimum_pence?: number | null
          client_rate_value_pence?: number | null
          contractor_display_label: string
          contractor_id: string
          contractor_note?: string | null
          contractor_quote_id: string
          contractor_rating_avg?: number | null
          fee_absorbs_card?: boolean | null
          fee_floor_pence?: number | null
          fee_cap_pence?: number | null
          fee_bales?: number | null
          contractor_rating_count?: number
          contractor_real_name?: string | null
          created_at?: string
          distance_miles?: number | null
          id?: string
          markup_rate: number
          price_basis?: string
          site_visit_required?: boolean
          status?: string
          submission_id: string
          unit_label?: string | null
          unit_quantity?: number | null
          valid_until: string
          withdrawn_at?: string | null
          viewed_at?: string | null
        }
        Update: {
          premium?: boolean
          client_price_pence?: number
          client_rate_minimum_pence?: number | null
          client_rate_value_pence?: number | null
          contractor_display_label?: string
          contractor_id?: string
          contractor_note?: string | null
          contractor_quote_id?: string
          contractor_rating_avg?: number | null
          fee_absorbs_card?: boolean | null
          fee_floor_pence?: number | null
          fee_cap_pence?: number | null
          fee_bales?: number | null
          contractor_rating_count?: number
          contractor_real_name?: string | null
          created_at?: string
          distance_miles?: number | null
          id?: string
          markup_rate?: number
          price_basis?: string
          site_visit_required?: boolean
          status?: string
          submission_id?: string
          unit_label?: string | null
          unit_quantity?: number | null
          valid_until?: string
          withdrawn_at?: string | null
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_quotes_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_quotes_contractor_quote_id_fkey"
            columns: ["contractor_quote_id"]
            isOneToOne: true
            referencedRelation: "contractor_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "client_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      contact_reveals: {
        Row: {
          contractor_id: string | null
          id: string
          job_id: string
          revealed_at: string
          route: string
        }
        Insert: {
          contractor_id?: string | null
          id?: string
          job_id: string
          revealed_at?: string
          route: string
        }
        Update: {
          contractor_id?: string | null
          id?: string
          job_id?: string
          revealed_at?: string
          route?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_reveals_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_reveals_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_reveals_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "my_opened_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_reveals_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "public_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_standing: {
        Row: {
          clean: boolean
          contact_other: number
          contact_quiet: number
          contact_won: number
          contacts: number
          visits: number
          visits_quiet: number
          watch: boolean
          computed_at: string
          computed_on: string
          contractor_id: string
          flags: number
          id: number
          median_hours: number | null
          moderated: boolean
          priced: number
          reasons: string[]
          rejected_msgs: number
          tier: string
          won: number
        }
        Insert: {
          clean: boolean
          contact_other?: number
          contact_quiet?: number
          contact_won?: number
          contacts?: number
          visits?: number
          visits_quiet?: number
          watch?: boolean
          computed_at?: string
          computed_on: string
          contractor_id: string
          flags: number
          id?: number
          median_hours?: number | null
          moderated: boolean
          priced: number
          reasons: string[]
          rejected_msgs: number
          tier: string
          won: number
        }
        Update: {
          clean?: boolean
          contact_other?: number
          contact_quiet?: number
          contact_won?: number
          contacts?: number
          visits?: number
          visits_quiet?: number
          watch?: boolean
          computed_at?: string
          computed_on?: string
          contractor_id?: string
          flags?: number
          id?: number
          median_hours?: number | null
          moderated?: boolean
          priced?: number
          reasons?: string[]
          rejected_msgs?: number
          tier?: string
          won?: number
        }
        Relationships: []
      }
      contractor_email_verifications: {
        Row: {
          contractor_id: string
          created_at: string
          email: string
          expires_at: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          contractor_id: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          contractor_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contractor_email_verifications_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_bank_details: {
        Row: {
          account_name: string
          account_number: string
          changed_count: number
          contractor_id: string
          created_at: string
          hold_until: string | null
          sort_code: string
          updated_at: string
        }
        Insert: {
          account_name: string
          account_number: string
          changed_count?: number
          contractor_id: string
          created_at?: string
          hold_until?: string | null
          sort_code: string
          updated_at?: string
        }
        Update: {
          account_name?: string
          account_number?: string
          changed_count?: number
          contractor_id?: string
          created_at?: string
          hold_until?: string | null
          sort_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      contractor_tenders: {
        Row: {
          contractor_id: string
          tender_id: string
          status: string | null
          notes: string | null
          seen_at: string | null
          updated_at: string
        }
        Insert: {
          contractor_id: string
          tender_id: string
          status?: string | null
          notes?: string | null
          seen_at?: string | null
          updated_at?: string
        }
        Update: {
          contractor_id?: string
          tender_id?: string
          status?: string | null
          notes?: string | null
          seen_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contractor_tenders_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_tenders_tender_id_fkey"
            columns: ["tender_id"]
            isOneToOne: false
            referencedRelation: "tenders"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_counties: {
        Row: {
          contractor_id: string
          county_id: number
        }
        Insert: {
          contractor_id: string
          county_id: number
        }
        Update: {
          contractor_id?: string
          county_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "contractor_counties_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_counties_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "counties"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_invoice_amounts: {
        Row: {
          client_after_pence: number | null
          client_before_pence: number | null
          contractor_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          invoiced_pence: number
          note: string | null
          quoted_pence: number
          recorded_by: string | null
          status: string
          submission_id: string
          updated_at: string
        }
        Insert: {
          client_after_pence?: number | null
          client_before_pence?: number | null
          contractor_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          invoiced_pence: number
          note?: string | null
          quoted_pence: number
          recorded_by?: string | null
          status: string
          submission_id: string
          updated_at?: string
        }
        Update: {
          client_after_pence?: number | null
          client_before_pence?: number | null
          contractor_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          invoiced_pence?: number
          note?: string | null
          quoted_pence?: number
          recorded_by?: string | null
          status?: string
          submission_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      contractor_payouts: {
        Row: {
          amount_pence: number
          contractor_id: string
          created_at: string
          id: string
          note: string | null
          paid_on: string
          recorded_by: string | null
          submission_id: string
        }
        Insert: {
          amount_pence: number
          contractor_id: string
          created_at?: string
          id?: string
          note?: string | null
          paid_on: string
          recorded_by?: string | null
          submission_id: string
        }
        Update: {
          amount_pence?: number
          contractor_id?: string
          created_at?: string
          id?: string
          note?: string | null
          paid_on?: string
          recorded_by?: string | null
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contractor_payouts_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "admin_contractor_outreach"
            referencedColumns: ["contractor_id"]
          },
          {
            foreignKeyName: "contractor_payouts_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_payouts_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_payouts_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "contractor_payouts_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_payouts_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      contractor_quotes: {
        Row: {
          confirm_token: string | null
          confirmed_by_contractor: boolean
          contractor_id: string
          contractor_price_pence: number
          created_at: string
          id: string
          invitation_id: string
          note_to_client: string | null
          notes_internal: string | null
          price_basis: string
          quote_type: string
          rate_minimum_pence: number | null
          rate_value_pence: number | null
          site_visit_required: boolean
          source: string
          submission_id: string
          superseded_by: string | null
          unit_label: string | null
          unit_quantity: number | null
          valid_until: string
        }
        Insert: {
          confirm_token?: string | null
          confirmed_by_contractor?: boolean
          contractor_id: string
          contractor_price_pence: number
          created_at?: string
          id?: string
          invitation_id: string
          note_to_client?: string | null
          notes_internal?: string | null
          price_basis?: string
          quote_type?: string
          rate_minimum_pence?: number | null
          rate_value_pence?: number | null
          site_visit_required?: boolean
          source: string
          submission_id: string
          superseded_by?: string | null
          unit_label?: string | null
          unit_quantity?: number | null
          valid_until: string
        }
        Update: {
          confirm_token?: string | null
          confirmed_by_contractor?: boolean
          contractor_id?: string
          contractor_price_pence?: number
          created_at?: string
          id?: string
          invitation_id?: string
          note_to_client?: string | null
          notes_internal?: string | null
          price_basis?: string
          quote_type?: string
          rate_minimum_pence?: number | null
          rate_value_pence?: number | null
          site_visit_required?: boolean
          source?: string
          submission_id?: string
          superseded_by?: string | null
          unit_label?: string | null
          unit_quantity?: number | null
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "contractor_quotes_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_quotes_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "job_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_quotes_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "contractor_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_quotes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "contractor_quotes_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "contractor_quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_ratings: {
        Row: {
          comment: string | null
          contractor_id: string
          created_at: string
          id: string
          stars: number
          submission_id: string
        }
        Insert: {
          comment?: string | null
          contractor_id: string
          created_at?: string
          id?: string
          stars: number
          submission_id: string
        }
        Update: {
          comment?: string | null
          contractor_id?: string
          created_at?: string
          id?: string
          stars?: number
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contractor_ratings_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_ratings_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_ratings_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "contractor_ratings_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_ratings_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: true
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      contractors: {
        Row: {
          avatar_path: string | null
          app_banner_dismissed_at: string | null
          tenders_enabled: boolean
          premium_comped_until: string | null
          open_comped_until: string | null
          premium_reinstated_at: string | null
          paid_only_since: string | null
          services_only: boolean
          invite_radius_miles: number | null
          messages_moderated_until: string | null
          contact_warned_at: string | null
          base_lat: number | null
          base_lng: number | null
          base_postcode: string
          business_name: string
          contact_name: string
          created_at: string
          email: string
          id: string
          notify_new_jobs: boolean
          notify_sms: boolean
          payout_before_balance: boolean
          phone: string
          phone_verified_at: string | null
          insurance_path: string | null
          certificate_paths: string[]
          conduct_version: string | null
          conduct_accepted_at: string | null
          receipt_email: string | null
          rating_avg: number | null
          rating_count: number
          services: number[]
          signup_source: Json | null
          status: string
          vetted_at: string | null
          website: string | null
          directory_blurb: string | null
          directory_listed: boolean
        }
        Insert: {
          avatar_path?: string | null
          app_banner_dismissed_at?: string | null
          tenders_enabled?: boolean
          premium_comped_until?: string | null
          open_comped_until?: string | null
          premium_reinstated_at?: string | null
          paid_only_since?: string | null
          services_only?: boolean
          invite_radius_miles?: number | null
          messages_moderated_until?: string | null
          contact_warned_at?: string | null
          base_lat?: number | null
          base_lng?: number | null
          base_postcode: string
          business_name: string
          contact_name: string
          created_at?: string
          email: string
          id: string
          notify_new_jobs?: boolean
          notify_sms?: boolean
          payout_before_balance?: boolean
          phone: string
          phone_verified_at?: string | null
          insurance_path?: string | null
          certificate_paths?: string[]
          conduct_version?: string | null
          conduct_accepted_at?: string | null
          receipt_email?: string | null
          rating_avg?: number | null
          rating_count?: number
          services?: number[]
          signup_source?: Json | null
          status?: string
          vetted_at?: string | null
          website?: string | null
          directory_blurb?: string | null
          directory_listed?: boolean
        }
        Update: {
          avatar_path?: string | null
          app_banner_dismissed_at?: string | null
          tenders_enabled?: boolean
          premium_comped_until?: string | null
          open_comped_until?: string | null
          premium_reinstated_at?: string | null
          paid_only_since?: string | null
          services_only?: boolean
          invite_radius_miles?: number | null
          messages_moderated_until?: string | null
          contact_warned_at?: string | null
          base_lat?: number | null
          base_lng?: number | null
          base_postcode?: string
          business_name?: string
          contact_name?: string
          created_at?: string
          email?: string
          id?: string
          notify_new_jobs?: boolean
          notify_sms?: boolean
          payout_before_balance?: boolean
          phone?: string
          phone_verified_at?: string | null
          insurance_path?: string | null
          certificate_paths?: string[]
          conduct_version?: string | null
          conduct_accepted_at?: string | null
          receipt_email?: string | null
          rating_avg?: number | null
          rating_count?: number
          services?: number[]
          signup_source?: Json | null
          status?: string
          vetted_at?: string | null
          website?: string | null
          directory_blurb?: string | null
          directory_listed?: boolean
        }
        Relationships: []
      }
      cost_per_acre: {
        Row: {
          acres: number
          avg_per_acre_pence: number
          computed_at: string
          county: string | null
          county_id: number | null
          high_per_acre_pence: number
          id: number
          jobs: number
          low_per_acre_pence: number
          median_per_acre_pence: number
          quotes: number
          region: string | null
          scope: string
          service: string
          service_id: number
          since: string
        }
        Insert: {
          acres: number
          avg_per_acre_pence: number
          computed_at: string
          county?: string | null
          county_id?: number | null
          high_per_acre_pence: number
          id?: never
          jobs: number
          low_per_acre_pence: number
          median_per_acre_pence: number
          quotes: number
          region?: string | null
          scope: string
          service: string
          service_id: number
          since: string
        }
        Update: {
          acres?: number
          avg_per_acre_pence?: number
          computed_at?: string
          county?: string | null
          county_id?: number | null
          high_per_acre_pence?: number
          id?: never
          jobs?: number
          low_per_acre_pence?: number
          median_per_acre_pence?: number
          quotes?: number
          region?: string | null
          scope?: string
          service?: string
          service_id?: number
          since?: string
        }
        Relationships: []
      }
      counties: {
        Row: {
          country: string
          covers: string | null
          id: number
          name: string
          region: string
        }
        Insert: {
          country?: string
          covers?: string | null
          id?: number
          name: string
          region: string
        }
        Update: {
          country?: string
          covers?: string | null
          id?: number
          name?: string
          region?: string
        }
        Relationships: []
      }
      cost_budgets: {
        Row: {
          area_acres: number | null
          cost_per_unit: number | null
          created_at: string
          crop_id: string
          id: string
          name: string
          season: number | null
          state: Json
          total_per_ha: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          area_acres?: number | null
          cost_per_unit?: number | null
          created_at?: string
          crop_id: string
          id?: string
          name: string
          season?: number | null
          state: Json
          total_per_ha?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          area_acres?: number | null
          cost_per_unit?: number | null
          created_at?: string
          crop_id?: string
          id?: string
          name?: string
          season?: number | null
          state?: Json
          total_per_ha?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      coverage_runs: {
        Row: {
          active_seconds: number
          applied_ha: number
          covered_ha: number
          created_at: string
          distance_m: number
          ended_at: string
          id: string
          overlap_ha: number
          site: string | null
          started_at: string
          task: string
          track: Json
          user_id: string
          width_m: number
        }
        Insert: {
          active_seconds: number
          applied_ha: number
          covered_ha: number
          created_at?: string
          distance_m: number
          ended_at: string
          id?: string
          overlap_ha: number
          site?: string | null
          started_at: string
          task?: string
          track: Json
          user_id: string
          width_m: number
        }
        Update: {
          active_seconds?: number
          applied_ha?: number
          covered_ha?: number
          created_at?: string
          distance_m?: number
          ended_at?: string
          id?: string
          overlap_ha?: number
          site?: string | null
          started_at?: string
          task?: string
          track?: Json
          user_id?: string
          width_m?: number
        }
        Relationships: []
      }
      cron_runs: {
        Row: {
          detail: Json | null
          error: string | null
          finished_at: string | null
          id: string
          name: string
          ok: boolean | null
          started_at: string
        }
        Insert: {
          detail?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          name: string
          ok?: boolean | null
          started_at?: string
        }
        Update: {
          detail?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: string
          name?: string
          ok?: boolean | null
          started_at?: string
        }
        Relationships: []
      }
      customer_sites: {
        Row: {
          acres: number | null
          county_id: number | null
          created_at: string
          customer_id: string
          id: string
          label: string
          lat: number | null
          lng: number | null
          postcode: string
          updated_at: string
        }
        Insert: {
          acres?: number | null
          county_id?: number | null
          created_at?: string
          customer_id: string
          id?: string
          label?: string
          lat?: number | null
          lng?: number | null
          postcode: string
          updated_at?: string
        }
        Update: {
          acres?: number | null
          county_id?: number | null
          created_at?: string
          customer_id?: string
          id?: string
          label?: string
          lat?: number | null
          lng?: number | null
          postcode?: string
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          contact_name: string | null
          created_at: string
          email: string
          id: string
          phone: string | null
          phone_verified_at: string | null
        }
        Insert: {
          contact_name?: string | null
          created_at?: string
          email: string
          id: string
          phone?: string | null
          phone_verified_at?: string | null
        }
        Update: {
          contact_name?: string | null
          created_at?: string
          email?: string
          id?: string
          phone?: string | null
          phone_verified_at?: string | null
        }
        Relationships: []
      }
      device_tokens: {
        Row: {
          app_version: string | null
          created_at: string
          id: string
          last_seen_at: string
          platform: string
          revoked_at: string | null
          token: string
          user_id: string
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_seen_at?: string
          platform: string
          revoked_at?: string | null
          token: string
          user_id: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          id?: string
          last_seen_at?: string
          platform?: string
          revoked_at?: string | null
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      books_accounts: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: number
          is_fixed_asset: boolean
          is_system: boolean
          ledger_id: string
          name: string
          type: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: number
          is_fixed_asset?: boolean
          is_system?: boolean
          ledger_id: string
          name: string
          type: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: number
          is_fixed_asset?: boolean
          is_system?: boolean
          ledger_id?: string
          name?: string
          type?: string
        }
        Relationships: []
      }
      books_entries: {
        Row: {
          counterparty: string | null
          created_at: string
          description: string | null
          entry_date: string
          external_id: string | null
          gross_pence: number
          id: number
          is_capital: boolean
          kind: string
          ledger_id: string
          meta: Json
          net_pence: number
          receipt_id: number | null
          reference: string | null
          source: string
          vat_code: string
          vat_pence: number
        }
        Insert: {
          counterparty?: string | null
          created_at?: string
          description?: string | null
          entry_date: string
          external_id?: string | null
          gross_pence?: number
          id?: number
          is_capital?: boolean
          kind: string
          ledger_id: string
          meta?: Json
          net_pence?: number
          receipt_id?: number | null
          reference?: string | null
          source?: string
          vat_code?: string
          vat_pence?: number
        }
        Update: {
          counterparty?: string | null
          created_at?: string
          description?: string | null
          entry_date?: string
          external_id?: string | null
          gross_pence?: number
          id?: number
          is_capital?: boolean
          kind?: string
          ledger_id?: string
          meta?: Json
          net_pence?: number
          receipt_id?: number | null
          reference?: string | null
          source?: string
          vat_code?: string
          vat_pence?: number
        }
        Relationships: []
      }
      books_bank_statements: {
        Row: {
          id: number
          ledger_id: string
          account_code: string
          file_name: string
          start_date: string
          end_date: string
          row_count: number
          opening_balance_pence: number | null
          closing_balance_pence: number | null
          rows: Json
          created_at: string
        }
        Insert: {
          id?: never
          ledger_id: string
          account_code: string
          file_name: string
          start_date: string
          end_date: string
          row_count: number
          opening_balance_pence?: number | null
          closing_balance_pence?: number | null
          rows: Json
          created_at?: string
        }
        Update: {
          id?: never
          ledger_id?: string
          account_code?: string
          file_name?: string
          start_date?: string
          end_date?: string
          row_count?: number
          opening_balance_pence?: number | null
          closing_balance_pence?: number | null
          rows?: Json
          created_at?: string
        }
        Relationships: []
      }
      books_filings: {
        Row: {
          sealed_body: string | null
          id: string
          ledger_id: string
          kind: string
          period_start: string
          period_end: string
          sandbox: boolean
          idempotency_key: string
          tinytax_filing_id: string | null
          status: string
          request: Json
          response: Json | null
          last_status: Json | null
          error: string | null
          documents: Json
          submitted_by: string | null
          created_at: string
          updated_at: string
          next_poll_at: string | null
        }
        Insert: {
          sealed_body?: string | null
          id?: string
          ledger_id: string
          kind: string
          period_start: string
          period_end: string
          sandbox: boolean
          idempotency_key?: string
          tinytax_filing_id?: string | null
          status?: string
          request: Json
          response?: Json | null
          last_status?: Json | null
          error?: string | null
          documents?: Json
          submitted_by?: string | null
          created_at?: string
          updated_at?: string
          next_poll_at?: string | null
        }
        Update: {
          sealed_body?: string | null
          id?: string
          ledger_id?: string
          kind?: string
          period_start?: string
          period_end?: string
          sandbox?: boolean
          idempotency_key?: string
          tinytax_filing_id?: string | null
          status?: string
          request?: Json
          response?: Json | null
          last_status?: Json | null
          error?: string | null
          documents?: Json
          submitted_by?: string | null
          created_at?: string
          updated_at?: string
          next_poll_at?: string | null
        }
        Relationships: []
      }
      books_ledgers: {
        Row: {
          address: string | null
          bank_details: string | null
          base_currency: string
          business_type: string
          company_number: string | null
          contractor_id: string
          created_at: string
          default_payment_account: string
          farming: boolean
          filing_secrets: string | null
          flat_rate_percent: number | null
          id: string
          inbound_code: string
          inbound_senders: string[]
          invoice_colour: string | null
          invoice_footer: string | null
          invoice_logo_path: string | null
          invoice_reply_to: string | null
          invoice_terms_days: number
          legal_name: string
          marketplace_auto: boolean
          marketplace_from: string | null
          tax_done: Json
          tax_profile: Json
          phone: string | null
          stripe_account_id: string | null
          stripe_charges_enabled: boolean
          stripe_connected_at: string | null
          stripe_details_submitted: boolean
          stripe_synced_at: string | null
          trading_name: string | null
          utr: string | null
          updated_at: string
          vat_number: string | null
          vat_registered: boolean
          vat_registration_date: string | null
          vat_scheme: string
          vat_quarter_stagger: number
          year_end: string | null
        }
        Insert: {
          address?: string | null
          bank_details?: string | null
          base_currency?: string
          business_type?: string
          company_number?: string | null
          contractor_id: string
          created_at?: string
          default_payment_account?: string
          farming?: boolean
          filing_secrets?: string | null
          flat_rate_percent?: number | null
          id?: string
          inbound_code?: string
          inbound_senders?: string[]
          invoice_colour?: string | null
          invoice_footer?: string | null
          invoice_logo_path?: string | null
          invoice_reply_to?: string | null
          invoice_terms_days?: number
          legal_name: string
          marketplace_auto?: boolean
          marketplace_from?: string | null
          tax_done?: Json
          tax_profile?: Json
          phone?: string | null
          stripe_account_id?: string | null
          stripe_charges_enabled?: boolean
          stripe_connected_at?: string | null
          stripe_details_submitted?: boolean
          stripe_synced_at?: string | null
          trading_name?: string | null
          utr?: string | null
          updated_at?: string
          vat_number?: string | null
          vat_registered?: boolean
          vat_registration_date?: string | null
          vat_scheme?: string
          vat_quarter_stagger?: number
          year_end?: string | null
        }
        Update: {
          address?: string | null
          bank_details?: string | null
          base_currency?: string
          business_type?: string
          company_number?: string | null
          contractor_id?: string
          created_at?: string
          default_payment_account?: string
          farming?: boolean
          filing_secrets?: string | null
          flat_rate_percent?: number | null
          id?: string
          inbound_code?: string
          inbound_senders?: string[]
          invoice_colour?: string | null
          invoice_footer?: string | null
          invoice_logo_path?: string | null
          invoice_reply_to?: string | null
          invoice_terms_days?: number
          legal_name?: string
          marketplace_auto?: boolean
          marketplace_from?: string | null
          tax_done?: Json
          tax_profile?: Json
          phone?: string | null
          stripe_account_id?: string | null
          stripe_charges_enabled?: boolean
          stripe_connected_at?: string | null
          stripe_details_submitted?: boolean
          stripe_synced_at?: string | null
          trading_name?: string | null
          utr?: string | null
          updated_at?: string
          vat_number?: string | null
          vat_registered?: boolean
          vat_registration_date?: string | null
          vat_scheme?: string
          vat_quarter_stagger?: number
          year_end?: string | null
        }
        Relationships: []
      }
      books_lines: {
        Row: {
          account_id: number
          credit_pence: number
          debit_pence: number
          entry_id: number
          id: number
          ledger_id: string
          memo: string | null
        }
        Insert: {
          account_id: number
          credit_pence?: number
          debit_pence?: number
          entry_id: number
          id?: number
          ledger_id: string
          memo?: string | null
        }
        Update: {
          account_id?: number
          credit_pence?: number
          debit_pence?: number
          entry_id?: number
          id?: number
          ledger_id?: string
          memo?: string | null
        }
        Relationships: []
      }
      books_receipts: {
        Row: {
          account_code: string | null
          ai_cost_usd: number
          ai_input_tokens: number
          ai_output_tokens: number
          ai_reads: number
          confidence: number | null
          counterparty: string | null
          counterparty_vat_number: string | null
          created_at: string
          currency: string | null
          description: string | null
          doc_date: string | null
          doc_type: string | null
          email_from: string | null
          email_subject: string | null
          email_to: string | null
          entry_id: number | null
          extracted: Json | null
          extraction_error: string | null
          file_name: string | null
          file_path: string | null
          gross_pence: number | null
          id: number
          ledger_id: string
          message_id: string | null
          mime_type: string | null
          net_pence: number | null
          notes: string | null
          payment_account_code: string | null
          processing_started_at: string | null
          received_at: string
          reference: string | null
          review_reasons: string | null
          sha256: string | null
          size_bytes: number | null
          source: string
          status: string
          updated_at: string
          vat_code: string | null
          vat_pence: number | null
        }
        Insert: {
          account_code?: string | null
          ai_cost_usd?: number
          ai_input_tokens?: number
          ai_output_tokens?: number
          ai_reads?: number
          confidence?: number | null
          counterparty?: string | null
          counterparty_vat_number?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          doc_date?: string | null
          doc_type?: string | null
          email_from?: string | null
          email_subject?: string | null
          email_to?: string | null
          entry_id?: number | null
          extracted?: Json | null
          extraction_error?: string | null
          file_name?: string | null
          file_path?: string | null
          gross_pence?: number | null
          id?: number
          ledger_id: string
          message_id?: string | null
          mime_type?: string | null
          net_pence?: number | null
          notes?: string | null
          payment_account_code?: string | null
          processing_started_at?: string | null
          received_at?: string
          reference?: string | null
          review_reasons?: string | null
          sha256?: string | null
          size_bytes?: number | null
          source?: string
          status?: string
          updated_at?: string
          vat_code?: string | null
          vat_pence?: number | null
        }
        Update: {
          account_code?: string | null
          ai_cost_usd?: number
          ai_input_tokens?: number
          ai_output_tokens?: number
          ai_reads?: number
          confidence?: number | null
          counterparty?: string | null
          counterparty_vat_number?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          doc_date?: string | null
          doc_type?: string | null
          email_from?: string | null
          email_subject?: string | null
          email_to?: string | null
          entry_id?: number | null
          extracted?: Json | null
          extraction_error?: string | null
          file_name?: string | null
          file_path?: string | null
          gross_pence?: number | null
          id?: number
          ledger_id?: string
          message_id?: string | null
          mime_type?: string | null
          net_pence?: number | null
          notes?: string | null
          payment_account_code?: string | null
          processing_started_at?: string | null
          received_at?: string
          reference?: string | null
          review_reasons?: string | null
          sha256?: string | null
          size_bytes?: number | null
          source?: string
          status?: string
          updated_at?: string
          vat_code?: string | null
          vat_pence?: number | null
        }
        Relationships: []
      }
      books_ai_reads: {
        Row: {
          at: string
          id: number
          ledger_id: string
          receipt_id: number | null
        }
        Insert: {
          at?: string
          id?: number
          ledger_id: string
          receipt_id?: number | null
        }
        Update: {
          at?: string
          id?: number
          ledger_id?: string
          receipt_id?: number | null
        }
        Relationships: []
      }
      ask_token_lots: {
        Row: { id: number; contractor_id: string; kind: string; tokens: number; remaining: number; expires_at: string | null; stripe_session_id: string | null; stripe_payment_intent_id: string | null; note: string | null; created_at: string }
        Insert: { id?: number; contractor_id: string; kind: string; tokens: number; remaining: number; expires_at?: string | null; stripe_session_id?: string | null; stripe_payment_intent_id?: string | null; note?: string | null; created_at?: string }
        Update: { id?: number; contractor_id?: string; kind?: string; tokens?: number; remaining?: number; expires_at?: string | null; stripe_session_id?: string | null; stripe_payment_intent_id?: string | null; note?: string | null; created_at?: string }
        Relationships: []
      }
      ask_questions: {
        Row: { id: number; contractor_id: string; lot_id: number | null; question: string; answer: string | null; status: string; refunded: boolean; model: string | null; tools: Json | null; input_tokens: number | null; output_tokens: number | null; cost_usd: number | null; error: string | null; created_at: string; finished_at: string | null; thread_id: number | null }
        Insert: { id?: number; contractor_id: string; lot_id?: number | null; question: string; answer?: string | null; status?: string; refunded?: boolean; model?: string | null; tools?: Json | null; input_tokens?: number | null; output_tokens?: number | null; cost_usd?: number | null; error?: string | null; created_at?: string; finished_at?: string | null; thread_id?: number | null }
        Update: { id?: number; contractor_id?: string; lot_id?: number | null; question?: string; answer?: string | null; status?: string; refunded?: boolean; model?: string | null; tools?: Json | null; input_tokens?: number | null; output_tokens?: number | null; cost_usd?: number | null; error?: string | null; created_at?: string; finished_at?: string | null; thread_id?: number | null }
        Relationships: []
      }
      ask_actions: {
        Row: { id: number; question_id: number; contractor_id: string; kind: string; input: Json; summary: Json; status: string; result: Json | null; error: string | null; created_at: string; finished_at: string | null }
        Insert: { id?: number; question_id: number; contractor_id: string; kind: string; input: Json; summary: Json; status?: string; result?: Json | null; error?: string | null; created_at?: string; finished_at?: string | null }
        Update: { id?: number; question_id?: number; contractor_id?: string; kind?: string; input?: Json; summary?: Json; status?: string; result?: Json | null; error?: string | null; created_at?: string; finished_at?: string | null }
        Relationships: []
      }
      hay_listings: {
        Row: {
          active: boolean
          bale_size: string
          closed_at: string | null
          contractor_id: string
          created_at: string
          description: string | null
          discounts: Json
          forage: string
          id: string
          price_pence: number
          stock_bales: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          bale_size: string
          closed_at?: string | null
          contractor_id: string
          created_at?: string
          description?: string | null
          discounts?: Json
          forage: string
          id?: string
          price_pence: number
          stock_bales: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          bale_size?: string
          closed_at?: string | null
          contractor_id?: string
          created_at?: string
          description?: string | null
          discounts?: Json
          forage?: string
          id?: string
          price_pence?: number
          stock_bales?: number
          updated_at?: string
        }
        Relationships: []
      }
      hay_order_groups: {
        Row: { bales: number; created_at: string; id: string; stripe_session_id: string | null; token: string; total_pence: number }
        Insert: { bales: number; created_at?: string; id?: string; stripe_session_id?: string | null; token?: string; total_pence: number }
        Update: { bales?: number; created_at?: string; id?: string; stripe_session_id?: string | null; token?: string; total_pence?: number }
        Relationships: []
      }
      hay_orders: {
        Row: {
          address: string | null
          bale_size: string
          bales: number
          confirmed_at: string | null
          confirmed_by: string | null
          contractor_id: string
          created_at: string
          customer_email: string
          customer_name: string
          customer_phone: string
          delivery_pence: number
          expires_at: string
          fee_pence: number
          forage: string
          fulfilled_at: string | null
          fulfilment: string
          group_id: string | null
          goods_pence: number
          id: string
          lat: number | null
          listing_id: string
          lng: number | null
          miles: number | null
          notes: string | null
          paid_at: string | null
          payout_pence: number | null
          payout_sent_at: string | null
          postcode: string
          problem_at: string | null
          problem_text: string | null
          refund_reason: string | null
          refunded_at: string | null
          reminded_at: string | null
          repeat_weeks: number | null
          schedule_id: string | null
          sms_ok: boolean
          status: string
          stripe_payment_intent_id: string | null
          stripe_session_id: string | null
          supplier_pence: number | null
          token: string
          total_pence: number
          unit_price_pence: number
        }
        Insert: {
          address?: string | null
          bale_size: string
          bales: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          contractor_id: string
          created_at?: string
          customer_email: string
          customer_name: string
          customer_phone: string
          delivery_pence?: number
          expires_at?: string
          fee_pence: number
          forage: string
          fulfilled_at?: string | null
          fulfilment: string
          group_id?: string | null
          goods_pence: number
          id?: string
          lat?: number | null
          listing_id: string
          lng?: number | null
          miles?: number | null
          notes?: string | null
          paid_at?: string | null
          payout_pence?: number | null
          payout_sent_at?: string | null
          postcode: string
          problem_at?: string | null
          problem_text?: string | null
          refund_reason?: string | null
          refunded_at?: string | null
          reminded_at?: string | null
          repeat_weeks?: number | null
          schedule_id?: string | null
          sms_ok?: boolean
          status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          supplier_pence?: never
          token?: string
          total_pence: number
          unit_price_pence: number
        }
        Update: {
          address?: string | null
          bale_size?: string
          bales?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          contractor_id?: string
          created_at?: string
          customer_email?: string
          customer_name?: string
          customer_phone?: string
          delivery_pence?: number
          expires_at?: string
          fee_pence?: number
          forage?: string
          fulfilled_at?: string | null
          fulfilment?: string
          group_id?: string | null
          goods_pence?: number
          id?: string
          lat?: number | null
          listing_id?: string
          lng?: number | null
          miles?: number | null
          notes?: string | null
          paid_at?: string | null
          payout_pence?: number | null
          payout_sent_at?: string | null
          postcode?: string
          problem_at?: string | null
          problem_text?: string | null
          refund_reason?: string | null
          refunded_at?: string | null
          reminded_at?: string | null
          repeat_weeks?: number | null
          schedule_id?: string | null
          sms_ok?: boolean
          status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          supplier_pence?: never
          token?: string
          total_pence?: number
          unit_price_pence?: number
        }
        Relationships: [
          {
            foreignKeyName: "hay_orders_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hay_orders_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "hay_order_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      hay_schedules: {
        Row: {
          address: string | null
          bales: number
          contractor_id: string
          created_at: string
          customer_email: string
          customer_name: string
          customer_phone: string
          every_weeks: number
          first_order_id: string | null
          fulfilment: string
          id: string
          last_paid_order_id: string | null
          lat: number | null
          listing_id: string
          lng: number | null
          next_due: string
          notes: string | null
          postcode: string
          reminded_for: string | null
          sms_ok: boolean
          status: string
          token: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          bales: number
          contractor_id: string
          created_at?: string
          customer_email: string
          customer_name: string
          customer_phone: string
          every_weeks: number
          first_order_id?: string | null
          fulfilment: string
          id?: string
          last_paid_order_id?: string | null
          lat?: number | null
          listing_id: string
          lng?: number | null
          next_due: string
          notes?: string | null
          postcode: string
          reminded_for?: string | null
          sms_ok?: boolean
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          bales?: number
          contractor_id?: string
          created_at?: string
          customer_email?: string
          customer_name?: string
          customer_phone?: string
          every_weeks?: number
          first_order_id?: string | null
          fulfilment?: string
          id?: string
          last_paid_order_id?: string | null
          lat?: number | null
          listing_id?: string
          lng?: number | null
          next_due?: string
          notes?: string | null
          postcode?: string
          reminded_for?: string | null
          sms_ok?: boolean
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      hay_county_stock: {
        Row: { county: string; lines: Json; open: boolean; last_in_reach_at: string | null; updated_at: string }
        Insert: { county: string; lines?: Json; open?: boolean; last_in_reach_at?: string | null; updated_at?: string }
        Update: { county?: string; lines?: Json; open?: boolean; last_in_reach_at?: string | null; updated_at?: string }
        Relationships: []
      }
      hay_stock_invites: {
        Row: { contractor_id: string; submission_id: string | null; created_at: string }
        Insert: { contractor_id: string; submission_id?: string | null; created_at?: string }
        Update: { contractor_id?: string; submission_id?: string | null; created_at?: string }
        Relationships: []
      }
      hay_suppliers: {
        Row: {
          collect: boolean
          collect_notes: string | null
          contractor_id: string
          created_at: string
          delivers: boolean
          delivery_fee_pence: number
          delivery_min_bales: number | null
          delivery_per_mile_pence: number
          delivery_radius_miles: number | null
          paused: boolean
          repeat_offered: boolean
          updated_at: string
          yard_lat: number
          yard_lng: number
          yard_place: string | null
          yard_postcode: string
        }
        Insert: {
          collect?: boolean
          collect_notes?: string | null
          contractor_id: string
          created_at?: string
          delivers?: boolean
          delivery_fee_pence?: number
          delivery_min_bales?: number | null
          delivery_per_mile_pence?: number
          delivery_radius_miles?: number | null
          paused?: boolean
          repeat_offered?: boolean
          updated_at?: string
          yard_lat: number
          yard_lng: number
          yard_place?: string | null
          yard_postcode: string
        }
        Update: {
          collect?: boolean
          collect_notes?: string | null
          contractor_id?: string
          created_at?: string
          delivers?: boolean
          delivery_fee_pence?: number
          delivery_min_bales?: number | null
          delivery_per_mile_pence?: number
          delivery_radius_miles?: number | null
          paused?: boolean
          repeat_offered?: boolean
          updated_at?: string
          yard_lat?: number
          yard_lng?: number
          yard_place?: string | null
          yard_postcode?: string
        }
        Relationships: []
      }
      heartbeat_results: {
        Row: { id: number; run_id: string; checked_at: string; check_name: string; ok: boolean; detail: string | null; ms: number | null }
        Insert: { id?: number; run_id: string; checked_at?: string; check_name: string; ok: boolean; detail?: string | null; ms?: number | null }
        Update: { id?: number; run_id?: string; checked_at?: string; check_name?: string; ok?: boolean; detail?: string | null; ms?: number | null }
        Relationships: []
      }
      admin_error_acks: {
        Row: { section: string; key: string; acked_at: string; acked_by: string | null }
        Insert: { section: string; key: string; acked_at?: string; acked_by?: string | null }
        Update: { section?: string; key?: string; acked_at?: string; acked_by?: string | null }
        Relationships: []
      }
      books_viewers: {
        Row: {
          id: number
          ledger_id: string
          email: string
          name: string | null
          token: string
          user_id: string | null
          invited_at: string
          accepted_at: string | null
          revoked_at: string | null
          last_seen_at: string | null
        }
        Insert: {
          id?: number
          ledger_id: string
          email: string
          name?: string | null
          token?: string
          user_id?: string | null
          invited_at?: string
          accepted_at?: string | null
          revoked_at?: string | null
          last_seen_at?: string | null
        }
        Update: {
          id?: number
          ledger_id?: string
          email?: string
          name?: string | null
          token?: string
          user_id?: string | null
          invited_at?: string
          accepted_at?: string | null
          revoked_at?: string | null
          last_seen_at?: string | null
        }
        Relationships: []
      }
      books_year_ends: {
        Row: {
          ledger_id: string
          period_end: string
          period_start: string
          figures: Json
          last_check: Json | null
          updated_at: string
        }
        Insert: {
          ledger_id: string
          period_end: string
          period_start: string
          figures: Json
          last_check?: Json | null
          updated_at?: string
        }
        Update: {
          ledger_id?: string
          period_end?: string
          period_start?: string
          figures?: Json
          last_check?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      books_hmrc_connections: {
        Row: { ledger_id: string; environment: string; vrn: string; tokens: string; scope: string | null; access_expires_at: string; refresh_expires_at: string; needs_reconnect: boolean; connected_by: string | null; connected_at: string; updated_at: string }
        Insert: { ledger_id: string; environment: string; vrn: string; tokens: string; scope?: string | null; access_expires_at: string; refresh_expires_at: string; needs_reconnect?: boolean; connected_by?: string | null; connected_at?: string; updated_at?: string }
        Update: { ledger_id?: string; environment?: string; vrn?: string; tokens?: string; scope?: string | null; access_expires_at?: string; refresh_expires_at?: string; needs_reconnect?: boolean; connected_by?: string | null; connected_at?: string; updated_at?: string }
        Relationships: []
      }
      books_vat_submissions: {
        Row: { id: string; ledger_id: string; environment: string; vrn: string; period_key: string; period_start: string; period_end: string; due: string | null; status: string; body: Json; receipt: Json | null; error: string | null; error_code: string | null; declared_at: string; submitted_by: string | null; created_at: string; updated_at: string }
        Insert: { id?: string; ledger_id: string; environment: string; vrn: string; period_key: string; period_start: string; period_end: string; due?: string | null; status?: string; body: Json; receipt?: Json | null; error?: string | null; error_code?: string | null; declared_at: string; submitted_by?: string | null; created_at?: string; updated_at?: string }
        Update: { id?: string; ledger_id?: string; environment?: string; vrn?: string; period_key?: string; period_start?: string; period_end?: string; due?: string | null; status?: string; body?: Json; receipt?: Json | null; error?: string | null; error_code?: string | null; declared_at?: string; submitted_by?: string | null; created_at?: string; updated_at?: string }
        Relationships: []
      }
      books_mileage_trips: {
        Row: {
          id: number
          ledger_id: string
          trip_date: string
          driver: string
          odometer_start: number
          journey: string | null
          purpose: string | null
          pay_code: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: number
          ledger_id: string
          trip_date: string
          driver: string
          odometer_start: number
          journey?: string | null
          purpose?: string | null
          pay_code?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: number
          ledger_id?: string
          trip_date?: string
          driver?: string
          odometer_start?: number
          journey?: string | null
          purpose?: string | null
          pay_code?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      books_rules: {
        Row: {
          id: number
          ledger_id: string
          match_text: string
          direction: string
          account_code: string | null
          vat_code: string | null
          paid_from: string | null
          created_at: string
        }
        Insert: {
          id?: number
          ledger_id: string
          match_text: string
          direction?: string
          account_code?: string | null
          vat_code?: string | null
          paid_from?: string | null
          created_at?: string
        }
        Update: {
          id?: number
          ledger_id?: string
          match_text?: string
          direction?: string
          account_code?: string | null
          vat_code?: string | null
          paid_from?: string | null
          created_at?: string
        }
        Relationships: []
      }
      books_customers: {
        Row: {
          address: string | null
          created_at: string
          email: string | null
          external_id: string | null
          id: number
          ledger_id: string
          name: string
          notes: string | null
          organisation: string | null
          phone: string | null
          updated_at: string
          vat_number: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string
          email?: string | null
          external_id?: string | null
          id?: number
          ledger_id: string
          name: string
          notes?: string | null
          organisation?: string | null
          phone?: string | null
          updated_at?: string
          vat_number?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          email?: string | null
          external_id?: string | null
          id?: number
          ledger_id?: string
          name?: string
          notes?: string | null
          organisation?: string | null
          phone?: string | null
          updated_at?: string
          vat_number?: string | null
        }
        Relationships: []
      }
      books_invoice_events: {
        Row: {
          at: string
          created_at: string
          detail: string | null
          id: number
          invoice_id: number
          kind: string
          message_id: string | null
          recipient: string | null
        }
        Insert: {
          at?: string
          created_at?: string
          detail?: string | null
          id?: number
          invoice_id: number
          kind: string
          message_id?: string | null
          recipient?: string | null
        }
        Update: {
          at?: string
          created_at?: string
          detail?: string | null
          id?: number
          invoice_id?: number
          kind?: string
          message_id?: string | null
          recipient?: string | null
        }
        Relationships: []
      }
      books_invoice_lines: {
        Row: {
          account_code: string
          description: string
          id: number
          invoice_id: number
          net_pence: number
          position: number
          quantity: number
          unit_pence: number
          vat_code: string
          vat_pence: number
        }
        Insert: {
          account_code?: string
          description: string
          id?: number
          invoice_id: number
          net_pence: number
          position: number
          quantity: number
          unit_pence: number
          vat_code?: string
          vat_pence: number
        }
        Update: {
          account_code?: string
          description?: string
          id?: number
          invoice_id?: number
          net_pence?: number
          position?: number
          quantity?: number
          unit_pence?: number
          vat_code?: string
          vat_pence?: number
        }
        Relationships: []
      }
      books_invoice_payments: {
        Row: {
          amount_pence: number
          created_at: string
          entry_id: number | null
          external_id: string | null
          id: number
          invoice_id: number
          method: string
          paid_on: string
          reference: string | null
        }
        Insert: {
          amount_pence: number
          created_at?: string
          entry_id?: number | null
          external_id?: string | null
          id?: number
          invoice_id: number
          method: string
          paid_on: string
          reference?: string | null
        }
        Update: {
          amount_pence?: number
          created_at?: string
          entry_id?: number | null
          external_id?: string | null
          id?: number
          invoice_id?: number
          method?: string
          paid_on?: string
          reference?: string | null
        }
        Relationships: []
      }
      books_invoices: {
        Row: {
          created_at: string
          customer_id: number
          due_date: string
          entry_id: number | null
          external_id: string | null
          gross_pence: number
          id: number
          issue_date: string
          ledger_id: string
          net_pence: number
          notes: string | null
          number: string
          paid_at: string | null
          paid_pence: number
          public_token: string
          sent_at: string | null
          sent_to: string | null
          status: string
          stripe_session_id: string | null
          updated_at: string
          vat_pence: number
          viewed_at: string | null
        }
        Insert: {
          created_at?: string
          customer_id: number
          due_date: string
          entry_id?: number | null
          external_id?: string | null
          gross_pence?: number
          id?: number
          issue_date: string
          ledger_id: string
          net_pence?: number
          notes?: string | null
          number: string
          paid_at?: string | null
          paid_pence?: number
          public_token: string
          sent_at?: string | null
          sent_to?: string | null
          status?: string
          stripe_session_id?: string | null
          updated_at?: string
          vat_pence?: number
          viewed_at?: string | null
        }
        Update: {
          created_at?: string
          customer_id?: number
          due_date?: string
          entry_id?: number | null
          external_id?: string | null
          gross_pence?: number
          id?: number
          issue_date?: string
          ledger_id?: string
          net_pence?: number
          notes?: string | null
          number?: string
          paid_at?: string | null
          paid_pence?: number
          public_token?: string
          sent_at?: string | null
          sent_to?: string | null
          status?: string
          stripe_session_id?: string | null
          updated_at?: string
          vat_pence?: number
          viewed_at?: string | null
        }
        Relationships: []
      }
      diary_entries: {
        Row: {
          created_at: string
          details: string | null
          done: boolean
          entry_date: string
          id: string
          start_time: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          details?: string | null
          done?: boolean
          entry_date: string
          id?: string
          start_time?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          details?: string | null
          done?: boolean
          entry_date?: string
          id?: string
          start_time?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      district_county_map: {
        Row: {
          admin_district: string
          county_id: number
        }
        Insert: {
          admin_district: string
          county_id: number
        }
        Update: {
          admin_district?: string
          county_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "district_county_map_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "counties"
            referencedColumns: ["id"]
          },
        ]
      }
      expansion_interest: {
        Row: {
          country_code: string
          country_name: string
          created_at: string
          details: string | null
          email: string
          id: number
          ip_country: string | null
          place: string | null
          side: string
          source_path: string | null
        }
        Insert: {
          country_code: string
          country_name: string
          created_at?: string
          details?: string | null
          email: string
          id?: never
          ip_country?: string | null
          place?: string | null
          side: string
          source_path?: string | null
        }
        Update: {
          country_code?: string
          country_name?: string
          created_at?: string
          details?: string | null
          email?: string
          id?: never
          ip_country?: string | null
          place?: string | null
          side?: string
          source_path?: string | null
        }
        Relationships: []
      }
      feedback: {
        Row: {
          contact_name: string | null
          created_at: string
          email: string | null
          handled_at: string | null
          handled_by: string | null
          id: string
          invitation_id: string | null
          message: string
          path: string | null
          role: string
          submission_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          contact_name?: string | null
          created_at?: string
          email?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          invitation_id?: string | null
          message: string
          path?: string | null
          role?: string
          submission_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          contact_name?: string | null
          created_at?: string
          email?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          invitation_id?: string | null
          message?: string
          path?: string | null
          role?: string
          submission_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "job_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      gsc_auth: {
        Row: {
          connected_at: string | null
          connected_email: string | null
          id: boolean
          refresh_token: string | null
        }
        Insert: {
          connected_at?: string | null
          connected_email?: string | null
          id?: boolean
          refresh_token?: string | null
        }
        Update: {
          connected_at?: string | null
          connected_email?: string | null
          id?: boolean
          refresh_token?: string | null
        }
        Relationships: []
      }
      inbound_email_events: {
        Row: {
          created_at: string
          from_email: string
          id: number
          invitation_id: string | null
          outcome: string
          parsed: Json | null
          raw_excerpt: string | null
          to_email: string
        }
        Insert: {
          created_at?: string
          from_email: string
          id?: number
          invitation_id?: string | null
          outcome: string
          parsed?: Json | null
          raw_excerpt?: string | null
          to_email: string
        }
        Update: {
          created_at?: string
          from_email?: string
          id?: number
          invitation_id?: string | null
          outcome?: string
          parsed?: Json | null
          raw_excerpt?: string | null
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "inbound_email_events_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "job_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbound_email_events_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_events: {
        Row: {
          contractor_id: string
          created_at: string
          event_type: string
          id: number
          invitation_id: string
          metadata: Json
        }
        Insert: {
          contractor_id: string
          created_at?: string
          event_type: string
          id?: number
          invitation_id: string
          metadata?: Json
        }
        Update: {
          contractor_id?: string
          created_at?: string
          event_type?: string
          id?: number
          invitation_id?: string
          metadata?: Json
        }
        Relationships: [
          {
            foreignKeyName: "invitation_events_invitation_fk"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "job_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_events_invitation_fk"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["id"]
          },
        ]
      }
      job_events: {
        Row: {
          actor_id: string | null
          actor_type: string
          created_at: string
          event_type: string
          from_status: string | null
          id: number
          job_id: string
          metadata: Json
          reason: string | null
          to_status: string | null
        }
        Insert: {
          actor_id?: string | null
          actor_type: string
          created_at?: string
          event_type: string
          from_status?: string | null
          id?: number
          job_id: string
          metadata?: Json
          reason?: string | null
          to_status?: string | null
        }
        Update: {
          actor_id?: string | null
          actor_type?: string
          created_at?: string
          event_type?: string
          from_status?: string | null
          id?: number
          job_id?: string
          metadata?: Json
          reason?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      job_invitations: {
        Row: {
          premium_offer: boolean
          open_first: boolean
          contact_revealed_at: string | null
          contractor_id: string
          decline_reason: string | null
          display_label: string | null
          distance_miles: number | null
          id: string
          opened_at: string | null
          sent_at: string
          status: string
          submission_id: string
          token: string
        }
        Insert: {
          premium_offer?: boolean
          open_first?: boolean
          contact_revealed_at?: string | null
          contractor_id: string
          decline_reason?: string | null
          display_label?: string | null
          distance_miles?: number | null
          id?: string
          opened_at?: string | null
          sent_at?: string
          status?: string
          submission_id: string
          token: string
        }
        Update: {
          premium_offer?: boolean
          open_first?: boolean
          contact_revealed_at?: string | null
          contractor_id?: string
          decline_reason?: string | null
          display_label?: string | null
          distance_miles?: number | null
          id?: string
          opened_at?: string | null
          sent_at?: string
          status?: string
          submission_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_invitations_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_invitations_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_invitations_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_invitations_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_invitations_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      job_messages: {
        Row: {
          alerted_at: string | null
          body: string
          created_at: string
          id: string
          invitation_id: string
          moderated_at: string | null
          moderation: string | null
          phase: string
          photo_paths: string[]
          read_at: string | null
          sender: string
          submission_id: string
        }
        Insert: {
          alerted_at?: string | null
          body: string
          created_at?: string
          id?: string
          invitation_id: string
          moderated_at?: string | null
          moderation?: string | null
          phase: string
          photo_paths?: string[]
          read_at?: string | null
          sender: string
          submission_id: string
        }
        Update: {
          alerted_at?: string | null
          body?: string
          created_at?: string
          id?: string
          invitation_id?: string
          moderated_at?: string | null
          moderation?: string | null
          phase?: string
          photo_paths?: string[]
          read_at?: string | null
          sender?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_messages_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "job_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_messages_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_messages_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_messages_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_messages_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_messages_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      job_notifications: {
        Row: {
          contractor_id: string
          job_id: string
          kind: string
          sent_at: string
        }
        Insert: {
          contractor_id: string
          job_id: string
          kind: string
          sent_at?: string
        }
        Update: {
          contractor_id?: string
          job_id?: string
          kind?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_notifications_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_notifications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_notifications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "my_opened_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_notifications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "public_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_parse_events: {
        Row: {
          action: string
          country: string | null
          created_at: string
          id: number
          ip: string
          outcome: string
          reason: string | null
        }
        Insert: {
          action: string
          country?: string | null
          created_at?: string
          id?: number
          ip: string
          outcome: string
          reason?: string | null
        }
        Update: {
          action?: string
          country?: string | null
          created_at?: string
          id?: number
          ip?: string
          outcome?: string
          reason?: string | null
        }
        Relationships: []
      }
      job_payments: {
        Row: {
          amount_pence: number
          attempts: number
          card_authenticated: boolean
          client_quote_id: string
          created_at: string
          currency: string
          due_at: string | null
          expires_at: string
          id: string
          kind: string
          last_attempt_at: string | null
          last_error: string | null
          paid_at: string | null
          refunded_at: string | null
          refunded_pence: number | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_customer_id: string | null
          stripe_payment_intent_id: string | null
          stripe_payment_method_id: string | null
          submission_id: string
        }
        Insert: {
          amount_pence: number
          attempts?: number
          card_authenticated?: boolean
          client_quote_id: string
          created_at?: string
          currency?: string
          due_at?: string | null
          expires_at: string
          id?: string
          kind?: string
          last_attempt_at?: string | null
          last_error?: string | null
          paid_at?: string | null
          refunded_at?: string | null
          refunded_pence?: number | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_method_id?: string | null
          submission_id: string
        }
        Update: {
          amount_pence?: number
          attempts?: number
          card_authenticated?: boolean
          client_quote_id?: string
          created_at?: string
          currency?: string
          due_at?: string | null
          expires_at?: string
          id?: string
          kind?: string
          last_attempt_at?: string | null
          last_error?: string | null
          paid_at?: string | null
          refunded_at?: string | null
          refunded_pence?: number | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_method_id?: string | null
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_payments_client_quote_id_fkey"
            columns: ["client_quote_id"]
            isOneToOne: false
            referencedRelation: "client_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_payments_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_payments_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_payments_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_payments_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      job_schedules: {
        Row: {
          active: boolean
          contractor_id: string | null
          contractor_mode: string
          created_at: string
          customer_id: string
          id: string
          interval_months: number
          last_run_at: string | null
          next_run_at: string
          runs: number
          source_submission_id: string
        }
        Insert: {
          active?: boolean
          contractor_id?: string | null
          contractor_mode?: string
          created_at?: string
          customer_id: string
          id?: string
          interval_months: number
          last_run_at?: string | null
          next_run_at: string
          runs?: number
          source_submission_id: string
        }
        Update: {
          active?: boolean
          contractor_id?: string | null
          contractor_mode?: string
          created_at?: string
          customer_id?: string
          id?: string
          interval_months?: number
          last_run_at?: string | null
          next_run_at?: string
          runs?: number
          source_submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_schedules_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_schedules_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_schedules_source_submission_id_fkey"
            columns: ["source_submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_schedules_source_submission_id_fkey"
            columns: ["source_submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_schedules_source_submission_id_fkey"
            columns: ["source_submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_schedules_source_submission_id_fkey"
            columns: ["source_submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      job_submission_parses: {
        Row: {
          created_at: string
          deterministic_output: Json
          error: string | null
          id: string
          latency_ms: number | null
          model_output: Json | null
          model_version: string | null
          parse_source: string | null
          prompt_version: string | null
          submission_id: string
        }
        Insert: {
          created_at?: string
          deterministic_output?: Json
          error?: string | null
          id?: string
          latency_ms?: number | null
          model_output?: Json | null
          model_version?: string | null
          parse_source?: string | null
          prompt_version?: string | null
          submission_id: string
        }
        Update: {
          created_at?: string
          deterministic_output?: Json
          error?: string | null
          id?: string
          latency_ms?: number | null
          model_output?: Json | null
          model_version?: string | null
          parse_source?: string | null
          prompt_version?: string | null
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_submission_parses_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submission_parses_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_submission_parses_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submission_parses_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      job_submissions: {
        Row: {
          premium_started_at: string | null
          premium_window: boolean
          open_first_until: string | null
          markup_arm: string | null
          markup_assigned_at: string | null
          markup_rate: number | null
          visit_decided_at: string | null
          visit_due_at: string | null
          visit_prev_status: string | null
          visit_reminded_at: string | null
          visit_revised_client_pence: number | null
          visit_revised_contractor_pence: number | null
          visit_revision_reason: string | null
          visit_status: string | null
          accepted_client_quote_id: string | null
          access_notes: string | null
          amended_at: string | null
          area_mapped_value: number | null
          area_source: string
          area_unit: string | null
          area_value: number | null
          awarded_at: string | null
          awarded_contractor_id: string | null
          boundary: Json | null
          client_token: string | null
          client_token_revoked_at: string | null
          completed_by_contractor_at: string | null
          confirmed_at: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_preference: string | null
          contractor_invoice_at: string | null
          contractor_invoice_name: string | null
          contractor_invoice_path: string | null
          county_id: number | null
          created_at: string
          customer_id: string | null
          details_text: string | null
          distributed_at: string | null
          draft_chased_at: string | null
          expires_at: string | null
          extra_work_of: string | null
          extra_work_origin: string | null
          first_refusal: boolean
          gate_w3w: string | null
          gate_width: string | null
          gclid: string | null
          handoff: string | null
          referrer: string | null
          landing_path: string | null
          hidden_at: string | null
          hidden_by: string | null
          id: string
          lat: number | null
          lng: number | null
          location_raw: string | null
          market_opens_at: string | null
          missing_fields: string[]
          model_version: string | null
          notify_sms: boolean
          obstacles: string | null
          parse_confidence: Json
          parse_source: string | null
          parsed_at: string | null
          photo_paths: string[]
          postcode: string | null
          preferred_contractor_id: string | null
          prompt_version: string | null
          quotes_notified_at: string | null
          raw_text: string
          repeat_of: string | null
          also_service_ids: number[]
          service_alternatives: string[]
          service_attributes: Json
          service_confirmed: boolean | null
          service_id: number | null
          service_verbatim: string | null
          sms_phone: string | null
          status: string
          target_date: string | null
          urgency: string | null
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        Insert: {
          premium_started_at?: string | null
          premium_window?: boolean
          open_first_until?: string | null
          markup_arm?: string | null
          markup_assigned_at?: string | null
          markup_rate?: number | null
          visit_decided_at?: string | null
          visit_due_at?: string | null
          visit_prev_status?: string | null
          visit_reminded_at?: string | null
          visit_revised_client_pence?: number | null
          visit_revised_contractor_pence?: number | null
          visit_revision_reason?: string | null
          visit_status?: string | null
          accepted_client_quote_id?: string | null
          access_notes?: string | null
          amended_at?: string | null
          area_mapped_value?: number | null
          area_source?: string
          area_unit?: string | null
          area_value?: number | null
          awarded_at?: string | null
          awarded_contractor_id?: string | null
          boundary?: Json | null
          client_token?: string | null
          client_token_revoked_at?: string | null
          completed_by_contractor_at?: string | null
          confirmed_at?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_preference?: string | null
          contractor_invoice_at?: string | null
          contractor_invoice_name?: string | null
          contractor_invoice_path?: string | null
          county_id?: number | null
          created_at?: string
          customer_id?: string | null
          details_text?: string | null
          distributed_at?: string | null
          draft_chased_at?: string | null
          expires_at?: string | null
          extra_work_of?: string | null
          extra_work_origin?: string | null
          first_refusal?: boolean
          gate_w3w?: string | null
          gate_width?: string | null
          gclid?: string | null
          handoff?: string | null
          referrer?: string | null
          landing_path?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          location_raw?: string | null
          market_opens_at?: string | null
          missing_fields?: string[]
          model_version?: string | null
          notify_sms?: boolean
          obstacles?: string | null
          parse_confidence?: Json
          parse_source?: string | null
          parsed_at?: string | null
          photo_paths?: string[]
          postcode?: string | null
          preferred_contractor_id?: string | null
          prompt_version?: string | null
          quotes_notified_at?: string | null
          raw_text: string
          repeat_of?: string | null
          also_service_ids?: number[]
          service_alternatives?: string[]
          service_attributes?: Json
          service_confirmed?: boolean | null
          service_id?: number | null
          service_verbatim?: string | null
          sms_phone?: string | null
          status?: string
          target_date?: string | null
          urgency?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          premium_started_at?: string | null
          premium_window?: boolean
          open_first_until?: string | null
          markup_arm?: string | null
          markup_assigned_at?: string | null
          markup_rate?: number | null
          visit_decided_at?: string | null
          visit_due_at?: string | null
          visit_prev_status?: string | null
          visit_reminded_at?: string | null
          visit_revised_client_pence?: number | null
          visit_revised_contractor_pence?: number | null
          visit_revision_reason?: string | null
          visit_status?: string | null
          accepted_client_quote_id?: string | null
          access_notes?: string | null
          amended_at?: string | null
          area_mapped_value?: number | null
          area_source?: string
          area_unit?: string | null
          area_value?: number | null
          awarded_at?: string | null
          awarded_contractor_id?: string | null
          boundary?: Json | null
          client_token?: string | null
          client_token_revoked_at?: string | null
          completed_by_contractor_at?: string | null
          confirmed_at?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_preference?: string | null
          contractor_invoice_at?: string | null
          contractor_invoice_name?: string | null
          contractor_invoice_path?: string | null
          county_id?: number | null
          created_at?: string
          customer_id?: string | null
          details_text?: string | null
          distributed_at?: string | null
          draft_chased_at?: string | null
          expires_at?: string | null
          extra_work_of?: string | null
          extra_work_origin?: string | null
          first_refusal?: boolean
          gate_w3w?: string | null
          gate_width?: string | null
          gclid?: string | null
          handoff?: string | null
          referrer?: string | null
          landing_path?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          location_raw?: string | null
          market_opens_at?: string | null
          missing_fields?: string[]
          model_version?: string | null
          notify_sms?: boolean
          obstacles?: string | null
          parse_confidence?: Json
          parse_source?: string | null
          parsed_at?: string | null
          photo_paths?: string[]
          postcode?: string | null
          preferred_contractor_id?: string | null
          prompt_version?: string | null
          quotes_notified_at?: string | null
          raw_text?: string
          repeat_of?: string | null
          also_service_ids?: number[]
          service_alternatives?: string[]
          service_attributes?: Json
          service_confirmed?: boolean | null
          service_id?: number | null
          service_verbatim?: string | null
          sms_phone?: string | null
          status?: string
          target_date?: string | null
          urgency?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_submissions_accepted_quote_fk"
            columns: ["accepted_client_quote_id"]
            isOneToOne: false
            referencedRelation: "client_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_awarded_contractor_id_fkey"
            columns: ["awarded_contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "counties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_extra_work_of_fkey"
            columns: ["extra_work_of"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_extra_work_of_fkey"
            columns: ["extra_work_of"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_submissions_extra_work_of_fkey"
            columns: ["extra_work_of"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_extra_work_of_fkey"
            columns: ["extra_work_of"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_submissions_preferred_contractor_id_fkey"
            columns: ["preferred_contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_repeat_of_fkey"
            columns: ["repeat_of"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_repeat_of_fkey"
            columns: ["repeat_of"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_submissions_repeat_of_fkey"
            columns: ["repeat_of"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_submissions_repeat_of_fkey"
            columns: ["repeat_of"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "job_submissions_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      job_work_photos: {
        Row: {
          contractor_id: string
          created_at: string
          id: string
          path: string
          phase: string
          submission_id: string
        }
        Insert: {
          contractor_id: string
          created_at?: string
          id?: string
          path: string
          phase: string
          submission_id: string
        }
        Update: {
          contractor_id?: string
          created_at?: string
          id?: string
          path?: string
          phase?: string
          submission_id?: string
        }
        Relationships: []
      }
      jobs: {
        Row: {
          bidding_opens_at: string
          budget_hint: string | null
          consent_at: string | null
          consent_to_share: boolean
          consent_wording_version: string | null
          county_id: number
          created_at: string
          created_by: string | null
          customer_email: string | null
          customer_first_name: string | null
          customer_name: string
          customer_phone: string
          description: string
          id: string
          postcode: string | null
          postcode_district: string | null
          service_ids: number[]
          status: string
          title: string
          town: string | null
        }
        Insert: {
          bidding_opens_at: string
          budget_hint?: string | null
          consent_at?: string | null
          consent_to_share?: boolean
          consent_wording_version?: string | null
          county_id: number
          created_at?: string
          created_by?: string | null
          customer_email?: string | null
          customer_first_name?: string | null
          customer_name: string
          customer_phone: string
          description: string
          id?: string
          postcode?: string | null
          postcode_district?: string | null
          service_ids?: number[]
          status?: string
          title: string
          town?: string | null
        }
        Update: {
          bidding_opens_at?: string
          budget_hint?: string | null
          consent_at?: string | null
          consent_to_share?: boolean
          consent_wording_version?: string | null
          county_id?: number
          created_at?: string
          created_by?: string | null
          customer_email?: string | null
          customer_first_name?: string | null
          customer_name?: string
          customer_phone?: string
          description?: string
          id?: string
          postcode?: string | null
          postcode_district?: string | null
          service_ids?: number[]
          status?: string
          title?: string
          town?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "counties"
            referencedColumns: ["id"]
          },
        ]
      }
      landing_views: {
        Row: {
          created_at: string
          gclid: string | null
          handoff: string | null
          id: number
          ip: string | null
          path: string
          referrer: string | null
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        Insert: {
          created_at?: string
          gclid?: string | null
          handoff?: string | null
          id?: number
          ip?: string | null
          path?: string
          referrer?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          created_at?: string
          gclid?: string | null
          handoff?: string | null
          id?: number
          ip?: string | null
          path?: string
          referrer?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: []
      }
      leads: {
        Row: {
          created_at: string
          contractor_id: string | null
          details: Json
          email: string | null
          full_name: string
          id: string
          job_hint: string | null
          job_id: string | null
          phone: string | null
          postcode: string | null
          source: string
          status: string
          submission_id: string | null
        }
        Insert: {
          created_at?: string
          contractor_id?: string | null
          details?: Json
          email?: string | null
          full_name: string
          id?: string
          job_hint?: string | null
          job_id?: string | null
          phone?: string | null
          postcode?: string | null
          source?: string
          status?: string
          submission_id?: string | null
        }
        Update: {
          created_at?: string
          contractor_id?: string | null
          details?: Json
          email?: string | null
          full_name?: string
          id?: string
          job_hint?: string | null
          job_id?: string | null
          phone?: string | null
          postcode?: string | null
          source?: string
          status?: string
          submission_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "my_opened_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "public_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "leads_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      notes: {
        Row: {
          content_md: string
          created_at: string
          excerpt: string | null
          featured: boolean
          hero_alt: string | null
          hero_path: string | null
          id: string
          primary_tag: string | null
          published: boolean
          published_at: string | null
          slug: string
          tags: string[]
          title: string
          updated_at: string
        }
        Insert: {
          content_md?: string
          created_at?: string
          excerpt?: string | null
          featured?: boolean
          hero_alt?: string | null
          hero_path?: string | null
          id?: string
          primary_tag?: string | null
          published?: boolean
          published_at?: string | null
          slug: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          content_md?: string
          created_at?: string
          excerpt?: string | null
          featured?: boolean
          hero_alt?: string | null
          hero_path?: string | null
          id?: string
          primary_tag?: string | null
          published?: boolean
          published_at?: string | null
          slug?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      page_events: {
        Row: {
          country: string | null
          created_at: string
          depth_pct: number | null
          doc_h: number | null
          has_gclid: boolean | null
          id: number
          kind: string
          label: string | null
          path: string
          seconds: number | null
          session_key: string
          utm_medium: string | null
          utm_source: string | null
          variant: string | null
          viewport_w: number | null
          x_pct: number | null
          y_pct: number | null
        }
        Insert: {
          country?: string | null
          created_at?: string
          depth_pct?: number | null
          doc_h?: number | null
          has_gclid?: boolean | null
          id?: never
          kind: string
          label?: string | null
          path: string
          seconds?: number | null
          session_key: string
          utm_medium?: string | null
          utm_source?: string | null
          variant?: string | null
          viewport_w?: number | null
          x_pct?: number | null
          y_pct?: number | null
        }
        Update: {
          country?: string | null
          created_at?: string
          depth_pct?: number | null
          doc_h?: number | null
          has_gclid?: boolean | null
          id?: never
          kind?: string
          label?: string | null
          path?: string
          seconds?: number | null
          session_key?: string
          utm_medium?: string | null
          utm_source?: string | null
          variant?: string | null
          viewport_w?: number | null
          x_pct?: number | null
          y_pct?: number | null
        }
        Relationships: []
      }
      pending_emails: {
        Row: {
          attempts: number
          created_at: string
          delivery_at: string | null
          delivery_detail: string | null
          delivery_status: string | null
          id: string
          kind: string
          payload: Json
          provider_message_id: string | null
          retry_count: number
          retry_of: string | null
          send_after: string | null
          sent_at: string | null
          status: string
          to_email: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          delivery_at?: string | null
          delivery_detail?: string | null
          delivery_status?: string | null
          id?: string
          kind: string
          payload?: Json
          provider_message_id?: string | null
          retry_count?: number
          retry_of?: string | null
          send_after?: string | null
          sent_at?: string | null
          status?: string
          to_email: string
        }
        Update: {
          attempts?: number
          created_at?: string
          delivery_at?: string | null
          delivery_detail?: string | null
          delivery_status?: string | null
          id?: string
          kind?: string
          payload?: Json
          provider_message_id?: string | null
          retry_count?: number
          retry_of?: string | null
          send_after?: string | null
          sent_at?: string | null
          status?: string
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_emails_retry_of_fkey"
            columns: ["retry_of"]
            isOneToOne: false
            referencedRelation: "pending_emails"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_push: {
        Row: {
          attempts: number
          body: string | null
          clicked_at: string | null
          clicks: number
          created_at: string
          detail: string | null
          email_id: string | null
          id: string
          kind: string
          link: string | null
          link_code: string | null
          payload: Json
          sent_at: string | null
          status: string
          title: string | null
          to_email: string
          user_id: string
        }
        Insert: {
          attempts?: number
          body?: string | null
          clicked_at?: string | null
          clicks?: number
          created_at?: string
          detail?: string | null
          email_id?: string | null
          id?: string
          kind: string
          link?: string | null
          link_code?: string | null
          payload?: Json
          sent_at?: string | null
          status?: string
          title?: string | null
          to_email: string
          user_id: string
        }
        Update: {
          attempts?: number
          body?: string | null
          clicked_at?: string | null
          clicks?: number
          created_at?: string
          detail?: string | null
          email_id?: string | null
          id?: string
          kind?: string
          link?: string | null
          link_code?: string | null
          payload?: Json
          sent_at?: string | null
          status?: string
          title?: string | null
          to_email?: string
          user_id?: string
        }
        Relationships: []
      }
      phone_verifications: {
        Row: {
          failures: number
          last_sent_at: string | null
          locked_until: string | null
          match_user_id: string | null
          phone: string | null
          sends_day: string | null
          sends_today: number
          updated_at: string
          user_id: string
          verified_at: string | null
        }
        Insert: {
          failures?: number
          last_sent_at?: string | null
          locked_until?: string | null
          match_user_id?: string | null
          phone?: string | null
          sends_day?: string | null
          sends_today?: number
          updated_at?: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          failures?: number
          last_sent_at?: string | null
          locked_until?: string | null
          match_user_id?: string | null
          phone?: string | null
          sends_day?: string | null
          sends_today?: number
          updated_at?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      platform_flags: {
        Row: {
          contractor_id: string | null
          created_at: string
          id: number
          rule: string
          sender: string
          submission_id: string | null
          surface: string
        }
        Insert: {
          contractor_id?: string | null
          created_at?: string
          id?: number
          rule: string
          sender: string
          submission_id?: string | null
          surface: string
        }
        Update: {
          contractor_id?: string | null
          created_at?: string
          id?: number
          rule?: string
          sender?: string
          submission_id?: string | null
          surface?: string
        }
        Relationships: []
      }
      priority_shadow: {
        Row: {
          backfilled: boolean
          booked_at: string | null
          booked_by: string | null
          booked_tier: string | null
          county_id: number | null
          direct: boolean
          distributed_at: string
          first_price_at: string | null
          first_price_by: string | null
          first_price_delay_h: number | null
          first_price_hours: number | null
          first_price_tier: string | null
          invited: number
          market_opens_at: string
          outcome: string | null
          prices_priority: number
          prices_responsive: number
          prices_standard: number
          priority_ids: string[]
          responsive_ids: string[]
          submission_id: string
          updated_at: string
          window_opens_at: string
        }
        Insert: {
          backfilled?: boolean
          booked_at?: string | null
          booked_by?: string | null
          booked_tier?: string | null
          county_id?: number | null
          direct: boolean
          distributed_at: string
          first_price_at?: string | null
          first_price_by?: string | null
          first_price_delay_h?: number | null
          first_price_hours?: number | null
          first_price_tier?: string | null
          invited: number
          market_opens_at: string
          outcome?: string | null
          prices_priority?: number
          prices_responsive?: number
          prices_standard?: number
          priority_ids: string[]
          responsive_ids: string[]
          submission_id: string
          updated_at?: string
          window_opens_at: string
        }
        Update: {
          backfilled?: boolean
          booked_at?: string | null
          booked_by?: string | null
          booked_tier?: string | null
          county_id?: number | null
          direct?: boolean
          distributed_at?: string
          first_price_at?: string | null
          first_price_by?: string | null
          first_price_delay_h?: number | null
          first_price_hours?: number | null
          first_price_tier?: string | null
          invited?: number
          market_opens_at?: string
          outcome?: string | null
          prices_priority?: number
          prices_responsive?: number
          prices_standard?: number
          priority_ids?: string[]
          responsive_ids?: string[]
          submission_id?: string
          updated_at?: string
          window_opens_at?: string
        }
        Relationships: []
      }
      recent_work_seed: {
        Row: {
          amount_pence: number
          created_at: string
          id: number
          note: string | null
          service_id: number
          sort_order: number
          source: string
        }
        Insert: {
          amount_pence: number
          created_at?: string
          id?: never
          note?: string | null
          service_id: number
          sort_order?: number
          source?: string
        }
        Update: {
          amount_pence?: number
          created_at?: string
          id?: never
          note?: string | null
          service_id?: number
          sort_order?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "recent_work_seed_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_backlink_counts: {
        Row: {
          brand: number
          exact: number
          partial: number
          path: string
          updated_at: string
          url: number
        }
        Insert: {
          brand?: number
          exact?: number
          partial?: number
          path: string
          updated_at?: string
          url?: number
        }
        Update: {
          brand?: number
          exact?: number
          partial?: number
          path?: string
          updated_at?: string
          url?: number
        }
        Relationships: []
      }
      seo_backlink_snapshots: {
        Row: {
          clicks: number
          done_at: string | null
          impressions: number
          links_brand: number
          links_exact: number
          links_partial: number
          links_url: number
          path: string
          position: number | null
          queries: Json
          taken_at: string
          week: string
        }
        Insert: {
          clicks?: number
          done_at?: string | null
          impressions?: number
          links_brand?: number
          links_exact?: number
          links_partial?: number
          links_url?: number
          path: string
          position?: number | null
          queries?: Json
          taken_at?: string
          week: string
        }
        Update: {
          clicks?: number
          done_at?: string | null
          impressions?: number
          links_brand?: number
          links_exact?: number
          links_partial?: number
          links_url?: number
          path?: string
          position?: number | null
          queries?: Json
          taken_at?: string
          week?: string
        }
        Relationships: []
      }
      seo_backlinks_done: {
        Row: {
          done_at: string
          done_by: string | null
          note: string | null
          path: string
        }
        Insert: {
          done_at?: string
          done_by?: string | null
          note?: string | null
          path: string
        }
        Update: {
          done_at?: string
          done_by?: string | null
          note?: string | null
          path?: string
        }
        Relationships: []
      }
      seo_opportunities: {
        Row: {
          agent_run_id: string | null
          clicks: number | null
          competing_pages: Json | null
          created_at: string
          ctr: number | null
          decided_at: string | null
          deferred: boolean
          draft_content: Json | null
          expected_ctr: number | null
          id: number
          impressions: number | null
          intent: string | null
          position: number | null
          query: string
          rationale: string
          related_note_id: string | null
          related_queries: Json | null
          review_notes: string | null
          status: string
          target_url: string | null
          type: string
          updated_at: string
          week_identified: string
        }
        Insert: {
          agent_run_id?: string | null
          clicks?: number | null
          competing_pages?: Json | null
          created_at?: string
          ctr?: number | null
          decided_at?: string | null
          deferred?: boolean
          draft_content?: Json | null
          expected_ctr?: number | null
          impressions?: number | null
          intent?: string | null
          position?: number | null
          query: string
          rationale?: string
          related_note_id?: string | null
          related_queries?: Json | null
          review_notes?: string | null
          status?: string
          target_url?: string | null
          type: string
          updated_at?: string
          week_identified: string
        }
        Update: {
          agent_run_id?: string | null
          clicks?: number | null
          competing_pages?: Json | null
          created_at?: string
          ctr?: number | null
          decided_at?: string | null
          deferred?: boolean
          draft_content?: Json | null
          expected_ctr?: number | null
          impressions?: number | null
          intent?: string | null
          position?: number | null
          query?: string
          rationale?: string
          related_note_id?: string | null
          related_queries?: Json | null
          review_notes?: string | null
          status?: string
          target_url?: string | null
          type?: string
          updated_at?: string
          week_identified?: string
        }
        Relationships: [
          {
            foreignKeyName: "seo_opportunities_related_note_id_fkey"
            columns: ["related_note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          area_priced: boolean
          id: number
          invite_radius_miles: number | null
          listed: boolean
          name: string
        }
        Insert: {
          area_priced?: boolean
          id?: number
          invite_radius_miles?: number | null
          listed?: boolean
          name: string
        }
        Update: {
          area_priced?: boolean
          id?: number
          invite_radius_miles?: number | null
          listed?: boolean
          name?: string
        }
        Relationships: []
      }
      security_anomalies: {
        Row: {
          cluster_key: string | null
          detected_at: string
          id: number
          message: string
          notified_at: string | null
          recent_count: number
          resolution: string | null
          resolved_at: string | null
          rule: string
          severity: string
          stream: string
          updated_at: string
        }
        Insert: {
          cluster_key?: string | null
          detected_at?: string
          id?: never
          message: string
          notified_at?: string | null
          recent_count?: number
          resolution?: string | null
          resolved_at?: string | null
          rule: string
          severity: string
          stream: string
          updated_at?: string
        }
        Update: {
          cluster_key?: string | null
          detected_at?: string
          id?: never
          message?: string
          notified_at?: string | null
          recent_count?: number
          resolution?: string | null
          resolved_at?: string | null
          rule?: string
          severity?: string
          stream?: string
          updated_at?: string
        }
        Relationships: []
      }
      security_audit_allowlist: {
        Row: {
          item: string
          kind: string
          reason: string
          reviewed_at: string
          reviewed_by: string | null
        }
        Insert: {
          item: string
          kind: string
          reason: string
          reviewed_at?: string
          reviewed_by?: string | null
        }
        Update: {
          item?: string
          kind?: string
          reason?: string
          reviewed_at?: string
          reviewed_by?: string | null
        }
        Relationships: []
      }
      security_probe_allowlist: {
        Row: {
          added_at: string
          added_by: string | null
          cidr: string
          reason: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          cidr: string
          reason: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          cidr?: string
          reason?: string
        }
        Relationships: []
      }
      security_probe_events: {
        Row: {
          actor_ip: string
          asn_org: string | null
          backfill: boolean
          cf_rule_id: string | null
          check_flag: boolean
          cluster_key: string
          cluster_label: string
          cluster_score: number
          country: string | null
          detected_at: string
          firing_id: string
          first_seen: string | null
          id: number
          ip_score: number
          ja4: string | null
          last_seen: string | null
          requests: number
          response_action: string | null
          response_expires_at: string | null
          severity: string
          signals: Json
          top_paths: Json
          user_agent: string | null
          window_end: string
          window_start: string
        }
        Insert: {
          actor_ip: string
          asn_org?: string | null
          backfill?: boolean
          cf_rule_id?: string | null
          check_flag?: boolean
          cluster_key: string
          cluster_label: string
          cluster_score: number
          country?: string | null
          detected_at?: string
          firing_id: string
          first_seen?: string | null
          id?: never
          ip_score?: number
          ja4?: string | null
          last_seen?: string | null
          requests?: number
          response_action?: string | null
          response_expires_at?: string | null
          severity: string
          signals?: Json
          top_paths?: Json
          user_agent?: string | null
          window_end: string
          window_start: string
        }
        Update: {
          actor_ip?: string
          asn_org?: string | null
          backfill?: boolean
          cf_rule_id?: string | null
          check_flag?: boolean
          cluster_key?: string
          cluster_label?: string
          cluster_score?: number
          country?: string | null
          detected_at?: string
          firing_id?: string
          first_seen?: string | null
          id?: never
          ip_score?: number
          ja4?: string | null
          last_seen?: string | null
          requests?: number
          response_action?: string | null
          response_expires_at?: string | null
          severity?: string
          signals?: Json
          top_paths?: Json
          user_agent?: string | null
          window_end?: string
          window_start?: string
        }
        Relationships: []
      }
      spray_records: {
        Row: {
          area_ha: number
          certificate: string | null
          conditions: string | null
          created_at: string
          customer: string | null
          dose: number
          dose_unit: string
          end_time: string | null
          equipment: string | null
          id: string
          mapp: string | null
          notes: string | null
          operator: string
          postcode: string | null
          product: string
          run_id: string | null
          site: string
          situation: string
          sprayed_on: string
          start_time: string | null
          stock_out_until: string | null
          target: string | null
          temp_c: number | null
          user_id: string
          water_l_ha: number | null
          wind_direction: string | null
          wind_mph: number | null
        }
        Insert: {
          area_ha: number
          certificate?: string | null
          conditions?: string | null
          created_at?: string
          customer?: string | null
          dose: number
          dose_unit?: string
          end_time?: string | null
          equipment?: string | null
          id?: string
          mapp?: string | null
          notes?: string | null
          operator: string
          postcode?: string | null
          product: string
          run_id?: string | null
          site: string
          situation: string
          sprayed_on: string
          start_time?: string | null
          stock_out_until?: string | null
          target?: string | null
          temp_c?: number | null
          user_id: string
          water_l_ha?: number | null
          wind_direction?: string | null
          wind_mph?: number | null
        }
        Update: {
          area_ha?: number
          certificate?: string | null
          conditions?: string | null
          created_at?: string
          customer?: string | null
          dose?: number
          dose_unit?: string
          end_time?: string | null
          equipment?: string | null
          id?: string
          mapp?: string | null
          notes?: string | null
          operator?: string
          postcode?: string | null
          product?: string
          run_id?: string | null
          site?: string
          situation?: string
          sprayed_on?: string
          start_time?: string | null
          stock_out_until?: string | null
          target?: string | null
          temp_c?: number | null
          user_id?: string
          water_l_ha?: number | null
          wind_direction?: string | null
          wind_mph?: number | null
        }
        Relationships: []
      }
      submission_notifications: {
        Row: {
          kind: string
          recipient: string
          sent_at: string
          submission_id: string
        }
        Insert: {
          kind: string
          recipient: string
          sent_at?: string
          submission_id: string
        }
        Update: {
          kind?: string
          recipient?: string
          sent_at?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "submission_notifications_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submission_notifications_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_invitations"
            referencedColumns: ["submission_id"]
          },
          {
            foreignKeyName: "submission_notifications_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "my_sq_won_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submission_notifications_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "sq_payout_ready"
            referencedColumns: ["submission_id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          ended_at: string | null
          started_at: string | null
          cancel_at_period_end: boolean
          plan: string | null
          price_pence: number | null
          tier: string
          contractor_id: string
          current_period_end: string | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
        }
        Insert: {
          ended_at?: string | null
          started_at?: string | null
          cancel_at_period_end?: boolean
          plan?: string | null
          price_pence?: number | null
          tier?: string
          contractor_id: string
          current_period_end?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          ended_at?: string | null
          started_at?: string | null
          cancel_at_period_end?: boolean
          plan?: string | null
          price_pence?: number | null
          tier?: string
          contractor_id?: string
          current_period_end?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: true
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
        ]
      }
      thread_visits: {
        Row: {
          cancelled_by: string | null
          created_at: string
          decided_at: string | null
          id: string
          invitation_id: string
          proposed_by: string
          starts_at: string
          status: string
          submission_id: string
        }
        Insert: {
          cancelled_by?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          invitation_id: string
          proposed_by: string
          starts_at: string
          status?: string
          submission_id: string
        }
        Update: {
          cancelled_by?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          invitation_id?: string
          proposed_by?: string
          starts_at?: string
          status?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "thread_visits_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "job_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thread_visits_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "job_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      tenders: {
        Row: {
          id: string
          source_key: string
          source: string
          notice_id: string | null
          kind: string
          fit: string
          title: string
          buyer: string
          description: string
          url: string
          published_at: string | null
          deadline: string | null
          contract_start: string | null
          contract_end: string | null
          action_by: string | null
          value_low: number | null
          value_high: number | null
          incumbent: string | null
          postcode: string | null
          county_id: number | null
          lat: number | null
          lng: number | null
          cpv: string | null
          matched: string | null
          score: number
          first_seen_at: string
          last_seen_at: string
          live_since: string | null
        }
        Insert: {
          id?: string
          source_key: string
          source: string
          notice_id?: string | null
          kind: string
          fit?: string
          title: string
          buyer?: string
          description?: string
          url: string
          published_at?: string | null
          deadline?: string | null
          contract_start?: string | null
          contract_end?: string | null
          action_by?: string | null
          value_low?: number | null
          value_high?: number | null
          incumbent?: string | null
          postcode?: string | null
          county_id?: number | null
          lat?: number | null
          lng?: number | null
          cpv?: string | null
          matched?: string | null
          score?: number
          first_seen_at?: string
          last_seen_at?: string
          live_since?: string | null
        }
        Update: {
          id?: string
          source_key?: string
          source?: string
          notice_id?: string | null
          kind?: string
          fit?: string
          title?: string
          buyer?: string
          description?: string
          url?: string
          published_at?: string | null
          deadline?: string | null
          contract_start?: string | null
          contract_end?: string | null
          action_by?: string | null
          value_low?: number | null
          value_high?: number | null
          incumbent?: string | null
          postcode?: string | null
          county_id?: number | null
          lat?: number | null
          lng?: number | null
          cpv?: string | null
          matched?: string | null
          score?: number
          first_seen_at?: string
          last_seen_at?: string
          live_since?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenders_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "counties"
            referencedColumns: ["id"]
          },
        ]
      }
      tractor_fuel_reports: {
        Row: {
          created_at: string
          hidden_at: string | null
          id: string
          litres_per_hour: number
          operation_id: string
          tractor_id: string | null
          tractor_name: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          hidden_at?: string | null
          id?: string
          litres_per_hour: number
          operation_id: string
          tractor_id?: string | null
          tractor_name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          hidden_at?: string | null
          id?: string
          litres_per_hour?: number
          operation_id?: string
          tractor_id?: string | null
          tractor_name?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      undeliverable_emails: {
        Row: {
          bounces: number
          email: string
          first_seen_at: string
          last_detail: string | null
          last_kind: string | null
          last_seen_at: string
        }
        Insert: {
          bounces?: number
          email: string
          first_seen_at?: string
          last_detail?: string | null
          last_kind?: string | null
          last_seen_at?: string
        }
        Update: {
          bounces?: number
          email?: string
          first_seen_at?: string
          last_detail?: string | null
          last_kind?: string | null
          last_seen_at?: string
        }
        Relationships: []
      }
      weed_id_events: {
        Row: {
          answer_name: string | null
          confidence: number | null
          cost_usd: number
          created_at: string
          error: string | null
          id: number
          input_tokens: number
          output_tokens: number
          user_id: string
          weed_slug: string | null
        }
        Insert: {
          answer_name?: string | null
          confidence?: number | null
          cost_usd?: number
          created_at?: string
          error?: string | null
          id?: number
          input_tokens?: number
          output_tokens?: number
          user_id: string
          weed_slug?: string | null
        }
        Update: {
          answer_name?: string | null
          confidence?: number | null
          cost_usd?: number
          created_at?: string
          error?: string | null
          id?: number
          input_tokens?: number
          output_tokens?: number
          user_id?: string
          weed_slug?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      books_line_view: {
        Row: {
          line_id: number
          ledger_id: string
          entry_id: number
          entry_date: string
          kind: string
          source: string
          counterparty: string | null
          reference: string | null
          description: string | null
          vat_code: string
          receipt_id: number | null
          account_code: string
          account_name: string
          account_type: string
          debit_pence: number
          credit_pence: number
          memo: string | null
          external_id: string | null
        }
        Relationships: []
      }
      contractor_standing_latest: {
        Row: {
          clean: boolean | null
          contact_other: number | null
          contact_quiet: number | null
          contact_won: number | null
          contacts: number | null
          visits: number | null
          visits_quiet: number | null
          watch: boolean | null
          computed_at: string | null
          computed_on: string | null
          contractor_id: string | null
          flags: number | null
          id: number | null
          median_hours: number | null
          moderated: boolean | null
          priced: number | null
          reasons: string[] | null
          rejected_msgs: number | null
          tier: string | null
          won: number | null
        }
        Relationships: []
      }
      admin_contractor_outreach: {
        Row: {
          contractor_id: string | null
          counties: number | null
          invited: number | null
          opened: number | null
          services_only: boolean | null
        }
        Relationships: []
      }
      county_coverage: {
        Row: {
          contractors: number | null
          name: string | null
        }
        Relationships: []
      }
      county_directory: {
        Row: {
          avatar_path: string | null
          business_name: string | null
          contractor_id: string | null
          county: string | null
          directory_blurb: string | null
          email: string | null
          rating_avg: number | null
          rating_count: number | null
          services: number[] | null
          services_only: boolean | null
          website: string | null
        }
        Relationships: []
      }
      county_service_coverage: {
        Row: {
          contractors: number | null
          name: string | null
          service_id: number | null
        }
        Relationships: []
      }
      jobs_in_progress: {
        Row: {
          county: string | null
          created_on: string | null
          ord: number | null
          service: string | null
          size_label: string | null
        }
        Relationships: []
      }
      my_opened_jobs: {
        Row: {
          budget_hint: string | null
          county: string | null
          county_id: number | null
          customer_first_name: string | null
          description: string | null
          id: string | null
          opened_at: string | null
          postcode_district: string | null
          service_ids: number[] | null
          status: string | null
          title: string | null
          town: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "counties"
            referencedColumns: ["id"]
          },
        ]
      }
      my_sq_invitations: {
        Row: {
          also_services: string[] | null
          premium_offer: boolean | null
          access_notes: string | null
          area_mapped_value: number | null
          area_source: string | null
          area_unit: string | null
          area_value: number | null
          boundary: Json | null
          county: string | null
          decline_reason: string | null
          distance_miles: number | null
          expires_at: string | null
          gate_width: string | null
          id: string | null
          job_state: string | null
          obstacles: string | null
          offered_until: string | null
          opened_at: string | null
          postcode_district: string | null
          sent_at: string | null
          service: string | null
          service_attributes: Json | null
          status: string | null
          submission_id: string | null
          target_date: string | null
          token: string | null
          urgency: string | null
        }
        Relationships: []
      }
      my_sq_won_jobs: {
        Row: {
          also_services: string[] | null
          access_notes: string | null
          area_mapped_value: number | null
          area_unit: string | null
          area_value: number | null
          awarded_at: string | null
          boundary: Json | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_preference: string | null
          contractor_invoice_at: string | null
          contractor_invoice_name: string | null
          contractor_price_pence: number | null
          county: string | null
          gate_w3w: string | null
          gate_width: string | null
          id: string | null
          lat: number | null
          lng: number | null
          obstacles: string | null
          paid_out_on: string | null
          paid_out_pence: number | null
          postcode: string | null
          service: string | null
          service_attributes: Json | null
          status: string | null
          target_date: string | null
          urgency: string | null
        }
        Relationships: []
      }
      public_jobs: {
        Row: {
          budget_hint: string | null
          county: string | null
          county_id: number | null
          created_at: string | null
          customer_first_name: string | null
          description: string | null
          id: string | null
          is_exclusive: boolean | null
          opened_at: string | null
          paid_access: boolean | null
          postcode_district: string | null
          service_ids: number[] | null
          title: string | null
          town: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jobs_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "counties"
            referencedColumns: ["id"]
          },
        ]
      }
      recent_work: {
        Row: {
          amount_pence: number | null
          area_mapped_value: number | null
          area_priced: boolean | null
          area_source: string | null
          area_unit: string | null
          area_value: number | null
          county: string | null
          ord: number | null
          service_name: string | null
          source: string | null
          stars: number | null
        }
        Relationships: []
      }
      sq_payout_ready: {
        Row: {
          business_name: string | null
          collected_pence: number | null
          contractor_id: string | null
          contractor_invoice_at: string | null
          owed_pence: number | null
          payout_before_balance: boolean | null
          status: string | null
          submission_id: string | null
          total_pence: number | null
        }
        Relationships: [
          {
            foreignKeyName: "job_submissions_awarded_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "contractors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      books_record_invoice_payment: {
        Args: {
          p_invoice_id: number
          p_paid_on: string
          p_amount_pence: number
          p_method: string
          p_reference: string
          p_external_id: string
          p_entry: Json
          p_lines: Json
        }
        Returns: number
      }
      books_ai_reads_this_month: {
        Args: { p_ledger_id: string }
        Returns: number
      }
      admin_ask_summary: { Args: never; Returns: Json }
      ask_tokens_grant_free: {
        Args: { p_contractor_id: string; p_tokens: number }
        Returns: boolean
      }
      ask_tokens_take: {
        Args: { p_contractor_id: string; p_question: string }
        Returns: number | null
      }
      ask_tokens_refund: {
        Args: { p_question_id: number; p_error?: string | null }
        Returns: boolean
      }
      books_reserve_ai_read: {
        Args: { p_receipt_id: number; p_started_at: string; p_cap: number }
        Returns: string
      }
      books_account_opening: {
        Args: { p_ledger_id: string; p_code: string; p_before: string }
        Returns: number
      }
      books_mileage_claimed: {
        Args: { p_ledger_id: string; p_driver: string; p_from: string; p_to: string }
        Returns: number
      }
      books_post_entry: {
        Args: { p_ledger_id: string; p_entry: Json; p_lines: Json }
        Returns: number
      }
      books_trial_balance: {
        Args: { p_ledger_id: string; p_from?: string; p_to?: string }
        Returns: {
          code: string
          name: string
          type: string
          is_fixed_asset: boolean
          is_system: boolean
          debit_pence: number
          credit_pence: number
        }[]
      }
      admin_premium_summary: { Args: never; Returns: Json }
      contractor_is_premium: {
        Args: { p_contractor_id: string }
        Returns: boolean
      }
      contractor_paid_only: {
        Args: { p_contractor_id: string }
        Returns: boolean
      }
      contractor_is_open: {
        Args: { p_contractor_id: string }
        Returns: boolean
      }
      contractor_tier: {
        Args: { p_contractor_id: string }
        Returns: string | null
      }
      sq_free_jobs_this_month: {
        Args: { p_contractor_id: string }
        Returns: number
      }
      sq_free_job_limit_reached: {
        Args: { p_contractor_id: string; p_submission_id: string }
        Returns: boolean
      }
      sq_withdraw_client_quote: {
        Args: {
          p_actor_id: string
          p_client_quote_id: string
          p_notify?: boolean
          p_reason: string
          p_submission_id: string
        }
        Returns: Json
      }
      sq_area_jobs: {
        Args: { p_contractor_id: string; p_since: string }
        Returns: {
          awarded_at: string | null
          awarded_contractor_id: string | null
          distributed_at: string | null
          id: string
          service_id: number | null
        }[]
      }
      sq_tenders_for: {
        Args: { p_contractor_id: string }
        Returns: {
          id: string
          kind: string
          fit: string
          title: string
          buyer: string
          description: string
          url: string
          published_at: string | null
          deadline: string | null
          contract_start: string | null
          contract_end: string | null
          action_by: string | null
          value_low: number | null
          value_high: number | null
          incumbent: string | null
          postcode: string | null
          county: string | null
          distance_miles: number | null
          source: string
          status: string | null
          notes: string | null
          is_new: boolean
        }[]
      }
      sq_tender_attention: {
        Args: { p_contractor_id: string }
        Returns: number
      }
      sq_market_data: {
        Args: { p_contractor_id: string }
        Returns: Json
      }
      sq_reveal_contact: {
        Args: { p_token: string }
        Returns: Json
      }
      admin_add_extra_work: {
        Args: {
          p_actor_id: string
          p_contractor_price_pence: number
          p_description: string
          p_price_basis: string
          p_reason: string
          p_submission_id: string
        }
        Returns: Json
      }
      admin_country_counts: {
        Args: { p_days?: number }
        Returns: {
          country: string
          interest: number
          outside_uk: number
          parses_ok: number
          parses_rejected: number
          visits: number
        }[]
      }
      admin_interest_counts: {
        Args: never
        Returns: {
          contractors: number
          country_name: string
          customers: number
        }[]
      }
      admin_prompt_counts: {
        Args: { p_days?: number }
        Returns: {
          country: string
          event: string
          n: number
        }[]
      }
      admin_dashboard: { Args: never; Returns: Json }
      contractor_add_extra_work: {
        Args: {
          p_contractor_id: string
          p_contractor_price_pence: number
          p_description: string
          p_note_to_client?: string
          p_price_basis: string
          p_submission_id: string
        }
        Returns: Json
      }
      admin_delete_submission: {
        Args: { p_submission_id: string }
        Returns: Json
      }
      admin_hide_drafts: {
        Args: { p_actor: string; p_ids: string[] }
        Returns: Json
      }
      admin_home_split_summary: { Args: { p_days?: number }; Returns: Json }
      admin_markup_test_summary: { Args: never; Returns: Json }
      admin_metrics: { Args: never; Returns: Json }
      admin_pass_summary: { Args: never; Returns: Json }
      admin_priority_summary: { Args: never; Returns: Json }
      admin_submission_board: {
        Args: {
          p_include_hidden?: boolean
          p_limit?: number
          p_search?: string
          p_statuses?: string[]
        }
        Returns: Json
      }
      admin_unhide_drafts: { Args: { p_ids: string[] }; Returns: Json }
      anon_exposed_functions: {
        Args: never
        Returns: {
          fn: string
        }[]
      }
      app_config_num: {
        Args: { p_default: number; p_key: string }
        Returns: number
      }
      auto_confirm_due_completions: { Args: never; Returns: number }
      award_submission: { Args: { p_session_id: string }; Returns: Json }
      begin_acceptance: {
        Args: {
          p_checkout_url: string
          p_client_quote_id: string
          p_client_token: string
          p_deposit_pence?: number
          p_session_expires_at: string
          p_session_id: string
        }
        Returns: Json
      }
      cancel_job_by_client: {
        Args: {
          p_fee_pence: number
          p_refund_pence: number
          p_submission_id: string
        }
        Returns: Json
      }
      claim_submission_for_customer: {
        Args: { p_customer_id: string; p_token: string }
        Returns: Json
      }
      client_price_pence: {
        Args: { p_contractor_pence: number; p_rate: number }
        Returns: number
      }
      confirm_completion_by_client: {
        Args: { p_submission_id: string }
        Returns: Json
      }
      confirm_email_quote: { Args: { p_confirm_token: string }; Returns: Json }
      cron_jobs_health: {
        Args: never
        Returns: {
          active: boolean
          command: string
          failures_24h: number
          jobname: string
          last_end: string
          last_message: string
          last_start: string
          last_status: string
          runs_24h: number
          schedule: string
        }[]
      }
      decline_invitation: {
        Args: { p_reason: string; p_token: string }
        Returns: Json
      }
      distribute_submission: {
        Args: { p_submission_id: string }
        Returns: Json
      }
      drain_emails_tick: { Args: never; Returns: number }
      email_queue_counts: { Args: never; Returns: Json }
      email_drain_health: {
        Args: { p_limit?: number }
        Returns: {
          body: string
          called_at: string
          status_code: number
        }[]
      }
      haversine_miles: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      hay_confirm: { Args: { p_by: string; p_order_id: string }; Returns: Json }
      hay_mark_fulfilled: { Args: { p_contractor_id: string; p_order_id: string }; Returns: Json }
      hay_mark_paid: { Args: { p_intent_id: string; p_session_id: string }; Returns: Json }
      hay_mark_refunded: {
        Args: { p_order_id: string; p_reason: string; p_restock?: boolean }
        Returns: Json
      }
      hay_near_misses: {
        Args: { p_bale_size: string; p_bales: number; p_forage: string; p_lat: number; p_lng: number }
        Returns: Json
      }
      hay_offers: {
        Args: { p_bale_size: string; p_bales: number; p_forage: string; p_lat: number; p_lng: number }
        Returns: {
          base_price_pence: number
          collect_notes: string | null
          delivery_min_bales: number | null
          delivery_pence: number
          description: string | null
          discounts: Json
          fee_pence: number
          fulfilment: string
          goods_pence: number
          listing_id: string
          miles: number | null
          repeat_offered: boolean
          stock_bales: number
          total_pence: number
          unit_price_pence: number
          yard_place: string | null
        }[]
      }
      hay_orders_tick: { Args: never; Returns: Json }
      hay_place_order: {
        Args: {
          p_address: string
          p_bales: number
          p_email: string
          p_expected_total: number
          p_fulfilment: string
          p_lat: number
          p_listing_id: string
          p_lng: number
          p_name: string
          p_notes: string
          p_phone: string
          p_postcode: string
          p_repeat_weeks?: number
          p_schedule_id?: string
          p_sms_ok?: boolean
        }
        Returns: Json
      }
      hay_place_split: {
        Args: {
          p_address: string
          p_email: string
          p_expected_total: number
          p_fulfilment: string
          p_lat: number
          p_lng: number
          p_name: string
          p_notes: string
          p_parts: Json
          p_phone: string
          p_postcode: string
        }
        Returns: Json
      }
      hay_split_candidates: {
        Args: { p_bale_size: string; p_forage: string; p_fulfilment: string; p_lat: number; p_lng: number }
        Returns: {
          contractor_id: string
          delivery_pence: number
          discounts: Json
          listing_id: string
          min_bales: number
          price_pence: number
          stock_bales: number
          yard_place: string | null
        }[]
      }
      hay_split_price: { Args: { p_fulfilment: string; p_lat: number; p_lng: number; p_parts: Json }; Returns: Json }
      hay_void_group: { Args: { p_group_id: string }; Returns: number }
      hay_price: {
        Args: { p_bales: number; p_fulfilment: string; p_lat: number; p_listing_id: string; p_lng: number }
        Returns: Json
      }
      hay_record_payout: { Args: { p_order_id: string; p_pence: number }; Returns: Json }
      hay_refunds_due: {
        Args: never
        Returns: Database['public']['Tables']['hay_orders']['Row'][]
      }
      hay_report_problem: { Args: { p_order_id: string; p_text: string }; Returns: Json }
      hay_void_order: { Args: { p_order_id: string }; Returns: boolean }
      invite_contractor_to_open_jobs: {
        Args: { p_contractor_id: string; p_county_id?: number }
        Returns: number
      }
      is_active_subscriber: { Args: { p_contractor: string }; Returns: boolean }
      is_admin: { Args: never; Returns: boolean }
      log_first_contact: {
        Args: { p_contractor_id: string; p_submission_id: string }
        Returns: Json
      }
      log_job_event: {
        // HAND-CORRECTED, and it will be lost on the next `gen types` run.
        // Supabase types a function argument as required and non-null when the
        // SQL declares no DEFAULT, regardless of whether the parameter accepts
        // null. Every one of these does: 38 job_events rows in production have
        // from_status and to_status both null (quote_received, job_amended,
        // consent_recorded — events that are not status transitions).
        // Re-apply this after regenerating, or give the SQL arguments defaults.
        Args: {
          p_actor_id: string | null
          p_actor_type: string
          p_event_type: string
          p_from: string | null
          p_job_id: string
          p_metadata: Json
          p_reason: string | null
          p_to: string | null
        }
        Returns: undefined
      }
      mark_completed_by_contractor: {
        Args: { p_contractor_id: string; p_submission_id: string }
        Returns: Json
      }
      mark_submission_completed: {
        Args: {
          p_operator_id: string
          p_reason: string
          p_submission_id: string
        }
        Returns: Json
      }
      notify_job_open: { Args: { p_job_id: string }; Returns: undefined }
      notify_paid_members: { Args: { p_job_id: string }; Returns: undefined }
      open_due_jobs: { Args: never; Returns: undefined }
      open_job: {
        Args: { p_job_id: string }
        Returns: {
          customer_email: string
          customer_name: string
          customer_phone: string
        }[]
      }
      open_submission_to_market: {
        Args: { p_reason?: string; p_submission_id: string }
        Returns: Json
      }
      record_invitation_view: { Args: { p_token: string; p_in_app?: boolean }; Returns: Json }
      record_undeliverable_email: {
        Args: { p_detail: string; p_email: string; p_kind: string }
        Returns: undefined
      }
      run_due_job_schedules: { Args: never; Returns: number }
      sealed_quote_tick: { Args: never; Returns: undefined }
      send_chase_emails: { Args: never; Returns: Json }
      service_label_from_text: { Args: { p_text: string }; Returns: string }
      sq_start_job: {
        Args: { p_submission_id: string; p_contractor_id: string }
        Returns: Json
      }
      pro_offer_link_hit: {
        Args: { p_id: string; p_count: boolean }
        Returns: undefined
      }
      sms_link_hit: {
        Args: { p_code: string; p_count?: boolean }
        Returns: string
      }
      sq_alert_overdue_balances: { Args: never; Returns: number }
      sq_cancellation_split: {
        Args: { p_submission_id: string }
        Returns: Json
      }
      sq_claim_due_balances: {
        Args: { p_limit?: number }
        Returns: {
          amount_pence: number
          attempts: number
          client_token: string
          contact_email: string
          max_attempts: number
          payment_id: string
          stripe_customer_id: string
          stripe_payment_method_id: string
          submission_id: string
        }[]
      }
      sq_clear_client_note: {
        Args: { p_client_quote_id: string }
        Returns: undefined
      }
      sq_deposit_pence: {
        Args: { p_client_price_pence: number; p_rate: number }
        Returns: number
      }
      sq_direct_window_tick: { Args: never; Returns: number }
      sq_fail_balance: {
        Args: { p_error: string; p_final?: boolean; p_payment_id: string }
        Returns: Json
      }
      sq_apply_invoice_amount: {
        Args: { p_actor: string; p_note?: string | null; p_submission_id: string }
        Returns: Json
      }
      sq_decline_invoice_amount: {
        Args: { p_actor: string; p_note?: string | null; p_submission_id: string }
        Returns: Json
      }
      sq_record_invoice_amount: {
        Args: { p_contractor_id: string; p_invoiced_pence: number | null; p_note: string | null; p_operator_id?: string | null; p_submission_id: string }
        Returns: Json
      }
      sq_mark_balance_transferred: {
        Args: { p_actor: string; p_note?: string | null; p_payment_id: string }
        Returns: Json
      }
      sq_cost_per_acre_refresh: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      sq_coverage_count: {
        Args: { p_county_id: number; p_lat?: number | null; p_lng?: number | null; p_service_name?: string | null }
        Returns: number
      }
      phone_owners: {
        Args: { p_phone: string; p_exclude?: string | null }
        Returns: {
          id: string
          email: string
          kind: string
          business_name: string | null
          verified: boolean
          created_at: string
        }[]
      }
      sq_is_internal_email: {
        Args: { p_email: string }
        Returns: boolean
      }
      sq_in_invite_range: {
        Args: { p_ct_lat: number; p_ct_lng: number; p_job_lat: number; p_job_lng: number }
        Returns: boolean
      }
      sq_invitation_reminder_tick: { Args: never; Returns: number }
      sq_invitation_label: {
        Args: { p_invitation_id: string }
        Returns: string
      }
      sq_invite_radius: {
        Args: { p_ct_radius: number | null; p_service_id: number | null }
        Returns: number
      }
      sq_invite_contractor: {
        Args: {
          p_contractor_id: string
          p_extra?: Json
          p_submission_id: string
        }
        Returns: boolean
      }
      sq_job_facts: { Args: { p_submission_id: string }; Returns: Json }
      sq_mark_quotes_viewed: {
        Args: { p_submission_id: string }
        Returns: number
      }
      sq_mark_thread_read: {
        Args: { p_invitation_id: string; p_reader: string }
        Returns: undefined
      }
      sq_notify_once: {
        Args: {
          p_kind: string
          p_payload: Json
          p_recipient: string
          p_submission_id: string
          p_to_email: string
        }
        Returns: boolean
      }
      sq_open_balance: { Args: { p_submission_id: string }; Returns: number }
      sq_payment_plan: { Args: { p_client_quote_id: string }; Returns: Json }
      sq_moderate_message: {
        Args: { p_approve: boolean; p_message_id: string }
        Returns: Json
      }
      sq_visit_accept: { Args: { p_submission_id: string }; Returns: Json }
      sq_visit_confirm: {
        Args: { p_contractor_id: string; p_submission_id: string }
        Returns: Json
      }
      sq_visit_declined: {
        Args: { p_refund_pence: number; p_submission_id: string }
        Returns: Json
      }
      sq_visit_revise: {
        Args: {
          p_contractor_id: string
          p_contractor_pence: number
          p_reason: string
          p_submission_id: string
        }
        Returns: Json
      }
      sq_visit_tick: { Args: never; Returns: Json }
      sq_post_message: {
        Args: {
          p_body: string
          p_checked_as: string
          p_invitation_id: string
          p_photo_paths?: string[]
          p_sender: string
        }
        Returns: Json
      }
      sq_publish_quote: { Args: { p_quote_id: string }; Returns: undefined }
      sq_quote_position: {
        Args: { p_contractor_id: string; p_submission_id: string }
        Returns: {
          price_position: number
          price_rank: number
          price_total: number
          viewed_at: string
        }[]
      }
      sq_service_label: {
        Args: { p_service_id: number; p_verbatim: string }
        Returns: string
      }
      sq_issue_receipt: {
        Args: {
          p_amount_pence: number
          p_contractor_id: string
          p_email_kind: string
          p_key: string
          p_kind: string
          p_paid_at: string
          p_payload: Json
          p_receipt_no: string
          p_submission_id: string
          p_to_email: string
        }
        Returns: boolean
      }
      sq_settle_balance: {
        Args: { p_intent_id: string; p_payment_id: string }
        Returns: Json
      }
      sq_submission_threads: {
        Args: { p_submission_id: string }
        Returns: {
          business_name: string
          display_label: string
          invitation_id: string
          state: string
        }[]
      }
      sq_close_customer: { Args: { p_email: string }; Returns: Json }
      sq_close_customer_account: { Args: { p_customer_id: string }; Returns: Json }
      sq_pass_price: {
        Args: { p_client_quote_id: string; p_reason: string; p_submission_id: string }
        Returns: Json
      }
      sq_unpass_price: {
        Args: { p_client_quote_id: string; p_submission_id: string }
        Returns: Json
      }
      sq_job_markup_rate: { Args: { p_submission_id: string }; Returns: number }
      sq_withdraw_job: {
        Args: { p_contractor_id?: string; p_reason: string; p_submission_id: string }
        Returns: Json
      }
      sq_priority_nightly: { Args: never; Returns: Json }
      sq_priority_shadow_tick: { Args: never; Returns: Json }
      sq_standing_compute: { Args: { p_on?: string }; Returns: Json }
      sq_thread_state: { Args: { p_invitation_id: string }; Returns: string }
      sq_thread_visit_answer: {
        Args: {
          p_accept: boolean
          p_by: string
          p_invitation_id: string
          p_visit_id: string
        }
        Returns: Json
      }
      sq_thread_visit_blocked: {
        Args: { p_by: string; p_invitation_id: string }
        Returns: string
      }
      sq_thread_visit_cancel: {
        Args: { p_by: string; p_invitation_id: string; p_visit_id: string }
        Returns: Json
      }
      sq_thread_visit_propose: {
        Args: { p_by: string; p_invitation_id: string; p_local: string }
        Returns: Json
      }
      sq_token: { Args: never; Returns: string }
      submit_client_rating: {
        Args: { p_client_token: string; p_comment: string; p_stars: number }
        Returns: Json
      }
      submit_contractor_quote: {
        Args: {
          p_confirmed: boolean
          p_note_to_client?: string
          p_notes: string
          p_price_basis?: string
          p_price_pence: number
          p_quote_type: string
          p_rate_minimum_pence: number
          p_rate_value_pence: number
          p_site_visit: boolean
          p_source: string
          p_token: string
          p_unit_label?: string
          p_unit_quantity?: number
          p_valid_until: string
        }
        Returns: Json
      }
      audit_anon_writable_rpcs: { Args: never; Returns: Json }
      detect_probe_detector_gap: { Args: never; Returns: undefined }
      probe_detector_state_merge: { Args: { p_patch: Json }; Returns: Json }
      security_anomaly_raise: {
        Args: {
          p_cluster_key?: string | null
          p_dedupe_hours?: number | null
          p_message: string
          p_rule: string
          p_severity: string
          p_stream: string
        }
        Returns: number
      }
      security_anomaly_resolve_rule: {
        Args: { p_cluster_key?: string | null; p_resolution?: string; p_rule: string }
        Returns: number
      }
      security_critical_email_tick: { Args: never; Returns: number }
      security_daily_digest_tick: { Args: never; Returns: boolean }
      undo_decline_invitation: { Args: { p_token: string }; Returns: Json }
      void_acceptance: { Args: { p_session_id: string }; Returns: Json }
      working_days_since: { Args: { p_from: string }; Returns: number }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
