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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      affiliation_requests: {
        Row: {
          id: string
          user_id: string
          requested_name: string
          description_or_context: string | null
          status: 'pending' | 'approved' | 'denied'
          admin_notes: string | null
          reviewed_by: string | null
          reviewed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          requested_name: string
          description_or_context?: string | null
          status?: 'pending' | 'approved' | 'denied'
          admin_notes?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          requested_name?: string
          description_or_context?: string | null
          status?: 'pending' | 'approved' | 'denied'
          admin_notes?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliation_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_events: {
        Row: {
          created_at: string
          duration_ms: number | null
          event_name: string
          id: string
          path: string
          referrer: string | null
          site_slug: string | null
          user_agent: string | null
          user_id: string | null
          visitor_id: string | null
        }
        Insert: {
          created_at?: string
          duration_ms?: number | null
          event_name: string
          id?: string
          path: string
          referrer?: string | null
          site_slug?: string | null
          user_agent?: string | null
          user_id?: string | null
          visitor_id?: string | null
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          event_name?: string
          id?: string
          path?: string
          referrer?: string | null
          site_slug?: string | null
          user_agent?: string | null
          user_id?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      broadway_metrics: {
        Row: {
          attendance: number
          capacity_percentage: number
          created_at: string
          date: string
          id: string
          poster_url: string | null
          show_type: string
          theater: string
          title: string
          weekly_gross: number
        }
        Insert: {
          attendance?: number
          capacity_percentage?: number
          created_at?: string
          date?: string
          id?: string
          poster_url?: string | null
          show_type: string
          theater: string
          title: string
          weekly_gross: number
        }
        Update: {
          attendance?: number
          capacity_percentage?: number
          created_at?: string
          date?: string
          id?: string
          poster_url?: string | null
          show_type?: string
          theater?: string
          title?: string
          weekly_gross?: number
        }
        Relationships: []
      }
      companies: {
        Row: {
          brand_accent_color: string | null
          brand_primary_color: string | null
          brand_text_color: string | null
          cover_image_url: string | null
          created_at: string
          description: string | null
          fun_facts: Json
          id: string
          location: string | null
          logo_url: string | null
          mission: string | null
          name: string
          owner_user_id: string | null
          tagline: string | null
          updated_at: string
          website_url: string | null
        }
        Insert: {
          brand_accent_color?: string | null
          brand_primary_color?: string | null
          brand_text_color?: string | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          fun_facts?: Json
          id?: string
          location?: string | null
          logo_url?: string | null
          mission?: string | null
          name: string
          owner_user_id?: string | null
          tagline?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          brand_accent_color?: string | null
          brand_primary_color?: string | null
          brand_text_color?: string | null
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          fun_facts?: Json
          id?: string
          location?: string | null
          logo_url?: string | null
          mission?: string | null
          name?: string
          owner_user_id?: string | null
          tagline?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      company_account_requests: {
        Row: {
          admin_notes: string | null
          company_email: string | null
          company_name: string
          company_password: string | null
          created_at: string
          created_company_id: string | null
          description: string | null
          id: string
          justification: string
          requester_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          website_url: string | null
        }
        Insert: {
          admin_notes?: string | null
          company_email?: string | null
          company_name: string
          company_password?: string | null
          created_at?: string
          created_company_id?: string | null
          description?: string | null
          id?: string
          justification: string
          requester_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          admin_notes?: string | null
          company_email?: string | null
          company_name?: string
          company_password?: string | null
          created_at?: string
          created_company_id?: string | null
          description?: string | null
          id?: string
          justification?: string
          requester_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      company_follows: {
        Row: {
          company_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_follows_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_photos: {
        Row: {
          caption: string | null
          company_id: string
          created_at: string
          id: string
          image_url: string
          uploaded_by: string
        }
        Insert: {
          caption?: string | null
          company_id: string
          created_at?: string
          id?: string
          image_url: string
          uploaded_by: string
        }
        Update: {
          caption?: string | null
          company_id?: string
          created_at?: string
          id?: string
          image_url?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_photos_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      connection_requests: {
        Row: {
          created_at: string
          id: string
          receiver_id: string
          sender_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          receiver_id: string
          sender_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          receiver_id?: string
          sender_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      connections: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
          id: string
        }
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
          id?: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
          id?: string
        }
        Relationships: []
      }
      credit_verification_requests: {
        Row: {
          admin_notes: string | null
          created_at: string
          credit_id: string
          id: string
          materials_urls: string[] | null
          notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_notes?: string | null
          created_at?: string
          credit_id: string
          id?: string
          materials_urls?: string[] | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_notes?: string | null
          created_at?: string
          credit_id?: string
          id?: string
          materials_urls?: string[] | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_verification_requests_credit_id_fkey"
            columns: ["credit_id"]
            isOneToOne: false
            referencedRelation: "credits"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_vouches: {
        Row: {
          created_at: string
          credit_id: string
          id: string
          voucher_id: string
        }
        Insert: {
          created_at?: string
          credit_id: string
          id?: string
          voucher_id: string
        }
        Update: {
          created_at?: string
          credit_id?: string
          id?: string
          voucher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_vouches_credit_id_fkey"
            columns: ["credit_id"]
            isOneToOne: false
            referencedRelation: "credits"
            referencedColumns: ["id"]
          },
        ]
      }
      credits: {
        Row: {
          company: string | null
          created_at: string
          id: string
          project: string
          role: string
          updated_at: string
          user_id: string
          verified: boolean
          year: number
        }
        Insert: {
          company?: string | null
          created_at?: string
          id?: string
          project: string
          role: string
          updated_at?: string
          user_id: string
          verified?: boolean
          year: number
        }
        Update: {
          company?: string | null
          created_at?: string
          id?: string
          project?: string
          role?: string
          updated_at?: string
          user_id?: string
          verified?: boolean
          year?: number
        }
        Relationships: []
      }
      event_rsvps: {
        Row: {
          attended: boolean
          attended_at: string | null
          created_at: string
          custom_answer: string | null
          email: string
          event_id: string
          id: string
          is_anonymous: boolean
          name: string
          role_type: string
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          attended?: boolean
          attended_at?: string | null
          created_at?: string
          custom_answer?: string | null
          email: string
          event_id: string
          id?: string
          is_anonymous?: boolean
          name: string
          role_type?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attended?: boolean
          attended_at?: string | null
          created_at?: string
          custom_answer?: string | null
          email?: string
          event_id?: string
          id?: string
          is_anonymous?: boolean
          name?: string
          role_type?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          created_at: string
          currency: string
          custom_question: string | null
          description: string | null
          event_date: string
          event_type: string | null
          id: string
          author_group_id: string | null
          author_identity: string
          image_position_x: number | null
          image_position_y: number | null
          image_positions: Json | null
          image_url: string | null
          image_urls: string[] | null
          image_zoom: number | null
          is_paid: boolean
          link_title: string | null
          link_url: string | null
          location: string | null
          payment_link_url: string | null
          price: number | null
          slug: string
          stripe_price_id: string | null
          title: string
          updated_at: string
          user_id: string
          visibility: string
        }
        Insert: {
          created_at?: string
          currency?: string
          custom_question?: string | null
          description?: string | null
          event_date: string
          event_type?: string | null
          id?: string
          author_group_id?: string | null
          author_identity?: string
          image_position_x?: number | null
          image_position_y?: number | null
          image_positions?: Json | null
          image_url?: string | null
          image_urls?: string[] | null
          image_zoom?: number | null
          is_paid?: boolean
          link_title?: string | null
          link_url?: string | null
          location?: string | null
          payment_link_url?: string | null
          price?: number | null
          slug?: string
          stripe_price_id?: string | null
          title: string
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          created_at?: string
          currency?: string
          custom_question?: string | null
          description?: string | null
          event_date?: string
          event_type?: string | null
          id?: string
          author_group_id?: string | null
          author_identity?: string
          image_position_x?: number | null
          image_position_y?: number | null
          image_positions?: Json | null
          image_url?: string | null
          image_urls?: string[] | null
          image_zoom?: number | null
          is_paid?: boolean
          link_title?: string | null
          link_url?: string | null
          location?: string | null
          payment_link_url?: string | null
          price?: number | null
          slug?: string
          stripe_price_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      event_recipients: {
        Row: {
          created_at: string
          event_id: string
          id: string
          recipient_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          recipient_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_recipients_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_groups: {
        Row: {
          created_at: string
          event_id: string
          group_id: string
        }
        Insert: {
          created_at?: string
          event_id: string
          group_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_groups_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      event_panelists: {
        Row: {
          badges: string[]
          bio: string | null
          cover_url: string | null
          created_at: string
          created_by: string | null
          display_name: string
          event_id: string
          headline: string | null
          headshot_url: string | null
          id: string
          is_active: boolean
          instagram_url: string | null
          location: string | null
          public_slug: string
          reel_url: string | null
          skills: string[]
          sort_order: number
          title: string | null
          updated_at: string
          user_id: string | null
          website_url: string | null
        }
        Insert: {
          badges?: string[]
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          display_name: string
          event_id: string
          headline?: string | null
          headshot_url?: string | null
          id?: string
          is_active?: boolean
          instagram_url?: string | null
          location?: string | null
          public_slug: string
          reel_url?: string | null
          skills?: string[]
          sort_order?: number
          title?: string | null
          updated_at?: string
          user_id?: string | null
          website_url?: string | null
        }
        Update: {
          badges?: string[]
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          display_name?: string
          event_id?: string
          headline?: string | null
          headshot_url?: string | null
          id?: string
          is_active?: boolean
          instagram_url?: string | null
          location?: string | null
          public_slug?: string
          reel_url?: string | null
          skills?: string[]
          sort_order?: number
          title?: string | null
          updated_at?: string
          user_id?: string | null
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_panelists_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      film_metrics: {
        Row: {
          created_at: string
          date: string
          id: string
          poster_url: string | null
          rating: number
          studio: string
          ticket_url: string | null
          title: string
          total_gross: number
          week_change: number
          weekend_gross: number
          weeks_in_release: number
        }
        Insert: {
          created_at?: string
          date?: string
          id?: string
          poster_url?: string | null
          rating?: number
          studio: string
          ticket_url?: string | null
          title: string
          total_gross?: number
          week_change?: number
          weekend_gross?: number
          weeks_in_release?: number
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          poster_url?: string | null
          rating?: number
          studio?: string
          ticket_url?: string | null
          title?: string
          total_gross?: number
          week_change?: number
          weekend_gross?: number
          weeks_in_release?: number
        }
        Relationships: []
      }
      group_chat_members: {
        Row: {
          group_chat_id: string
          id: string
          joined_at: string
          user_id: string
        }
        Insert: {
          group_chat_id: string
          id?: string
          joined_at?: string
          user_id: string
        }
        Update: {
          group_chat_id?: string
          id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_chat_members_group_chat_id_fkey"
            columns: ["group_chat_id"]
            isOneToOne: false
            referencedRelation: "project_group_chats"
            referencedColumns: ["id"]
          },
        ]
      }
      group_chat_messages: {
        Row: {
          content: string
          created_at: string
          group_chat_id: string
          id: string
          sender_id: string
        }
        Insert: {
          content: string
          created_at?: string
          group_chat_id: string
          id?: string
          sender_id: string
        }
        Update: {
          content?: string
          created_at?: string
          group_chat_id?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_chat_messages_group_chat_id_fkey"
            columns: ["group_chat_id"]
            isOneToOne: false
            referencedRelation: "project_group_chats"
            referencedColumns: ["id"]
          },
        ]
      }
      group_admins: {
        Row: {
          created_at: string
          email: string | null
          group_id: string
          id: string
          invited_by: string | null
          role: string
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          group_id: string
          id?: string
          invited_by?: string | null
          role?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          group_id?: string
          id?: string
          invited_by?: string | null
          role?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_admins_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          group_id: string
          id: string
          invited_by: string | null
          membership_status_on_accept: string
          personal_note: string | null
          platform_invite_id: string | null
          status: string
          token: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          group_id: string
          id?: string
          invited_by?: string | null
          membership_status_on_accept?: string
          personal_note?: string | null
          platform_invite_id?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          group_id?: string
          id?: string
          invited_by?: string | null
          membership_status_on_accept?: string
          personal_note?: string | null
          platform_invite_id?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_invites_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_invites_platform_invite_id_fkey"
            columns: ["platform_invite_id"]
            isOneToOne: false
            referencedRelation: "platform_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          group_id: string
          id: string
          joined_at: string
          status: string
          user_id: string
        }
        Insert: {
          group_id: string
          id?: string
          joined_at?: string
          status?: string
          user_id: string
        }
        Update: {
          group_id?: string
          id?: string
          joined_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_resources: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          group_id: string
          id: string
          is_published: boolean
          title: string
          updated_at: string
          url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          group_id: string
          id?: string
          is_published?: boolean
          title: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          group_id?: string
          id?: string
          is_published?: boolean
          title?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_resources_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          created_at: string
          description: string | null
          faculty_owner_id: string | null
          id: string
          is_listed: boolean
          members_can_post: boolean
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          faculty_owner_id?: string | null
          id?: string
          is_listed?: boolean
          members_can_post?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          faculty_owner_id?: string | null
          id?: string
          is_listed?: boolean
          members_can_post?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      industry_highlights: {
        Row: {
          category: string
          content: string
          created_at: string
          date: string
          id: string
        }
        Insert: {
          category?: string
          content: string
          created_at?: string
          date?: string
          id?: string
        }
        Update: {
          category?: string
          content?: string
          created_at?: string
          date?: string
          id?: string
        }
        Relationships: []
      }
      job_post_credits: {
        Row: {
          credits: number
          updated_at: string
          user_id: string
        }
        Insert: {
          credits?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          credits?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          created_at: string
          id: string
          read_at: string | null
          receiver_id: string
          sender_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          read_at?: string | null
          receiver_id: string
          sender_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          read_at?: string | null
          receiver_id?: string
          sender_id?: string
        }
        Relationships: []
      }
      jobs_email_summary_queue: {
        Row: {
          id: string
          notification_id: string
          event_kind: string
          recipient_id: string
          context_notification_id: string | null
          status: string
          attempts: number
          claimed_at: string | null
          last_attempt_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          notification_id: string
          event_kind: string
          recipient_id: string
          context_notification_id?: string | null
          status?: string
          attempts?: number
          claimed_at?: string | null
          last_attempt_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          notification_id?: string
          event_kind?: string
          recipient_id?: string
          context_notification_id?: string | null
          status?: string
          attempts?: number
          claimed_at?: string | null
          last_attempt_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_email_summary_queue_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: true
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_email_summary_queue_context_notification_id_fkey"
            columns: ["context_notification_id"]
            isOneToOne: false
            referencedRelation: "jobs_notification_email_context"
            referencedColumns: ["notification_id"]
          },
        ]
      }
      jobs_email_summary_delivery: {
        Row: {
          id: string
          recipient_id: string
          status: string
          item_count: number
          sent_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          recipient_id: string
          status?: string
          item_count?: number
          sent_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          recipient_id?: string
          status?: string
          item_count?: number
          sent_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      jobs_notification_email_context: {
        Row: {
          notification_id: string
          application_id: string
          actor_id: string
          recipient_id: string
          role_id: string
          action: string
          created_at: string
        }
        Insert: {
          notification_id: string
          application_id: string
          actor_id: string
          recipient_id: string
          role_id: string
          action: string
          created_at?: string
        }
        Update: {
          notification_id?: string
          application_id?: string
          actor_id?: string
          recipient_id?: string
          role_id?: string
          action?: string
          created_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          data: Json | null
          id: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          data?: Json | null
          id?: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          data?: Json | null
          id?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      nyc_shows: {
        Row: {
          accessibility_features: string[] | null
          badges: string[] | null
          borough: string
          category: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          is_anonymous: boolean | null
          lottery_info: string | null
          official_url: string | null
          poster_url: string | null
          price_tier: string
          run_end: string | null
          run_start: string | null
          rush_policy: string | null
          saves_count: number | null
          show_times: string | null
          show_type: string
          submitted_by: string | null
          title: string
          updated_at: string
          venue: string
        }
        Insert: {
          accessibility_features?: string[] | null
          badges?: string[] | null
          borough?: string
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          is_anonymous?: boolean | null
          lottery_info?: string | null
          official_url?: string | null
          poster_url?: string | null
          price_tier?: string
          run_end?: string | null
          run_start?: string | null
          rush_policy?: string | null
          saves_count?: number | null
          show_times?: string | null
          show_type?: string
          submitted_by?: string | null
          title: string
          updated_at?: string
          venue: string
        }
        Update: {
          accessibility_features?: string[] | null
          badges?: string[] | null
          borough?: string
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          is_anonymous?: boolean | null
          lottery_info?: string | null
          official_url?: string | null
          poster_url?: string | null
          price_tier?: string
          run_end?: string | null
          run_start?: string | null
          rush_policy?: string | null
          saves_count?: number | null
          show_times?: string | null
          show_type?: string
          submitted_by?: string | null
          title?: string
          updated_at?: string
          venue?: string
        }
        Relationships: []
      }
      opportunities: {
        Row: {
          action_type: string
          company: string | null
          compensation: string | null
          created_at: string
          deadline: string | null
          description: string
          duration: string | null
          experience_level: string
          id: string
          image_url: string | null
          is_featured: boolean
          is_public: boolean
          is_remote: boolean
          link_title: string | null
          link_url: string | null
          location: string | null
          posted_by: string
          requirements: string[]
          roles: string[]
          start_date: string | null
          status: string
          tags: string[]
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          action_type?: string
          company?: string | null
          compensation?: string | null
          created_at?: string
          deadline?: string | null
          description: string
          duration?: string | null
          experience_level?: string
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_public?: boolean
          is_remote?: boolean
          link_title?: string | null
          link_url?: string | null
          location?: string | null
          posted_by: string
          requirements?: string[]
          roles?: string[]
          start_date?: string | null
          status?: string
          tags?: string[]
          title: string
          type?: string
          updated_at?: string
        }
        Update: {
          action_type?: string
          company?: string | null
          compensation?: string | null
          created_at?: string
          deadline?: string | null
          description?: string
          duration?: string | null
          experience_level?: string
          id?: string
          image_url?: string | null
          is_featured?: boolean
          is_public?: boolean
          is_remote?: boolean
          link_title?: string | null
          link_url?: string | null
          location?: string | null
          posted_by?: string
          requirements?: string[]
          roles?: string[]
          start_date?: string | null
          status?: string
          tags?: string[]
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      opportunity_applications: {
        Row: {
          additional_materials: Json | null
          applicant_id: string
          created_at: string
          id: string
          include_profile: boolean
          message: string | null
          opportunity_id: string
          portfolio_url: string | null
          resume_url: string | null
          status: string
          updated_at: string
        }
        Insert: {
          additional_materials?: Json | null
          applicant_id: string
          created_at?: string
          id?: string
          include_profile?: boolean
          message?: string | null
          opportunity_id: string
          portfolio_url?: string | null
          resume_url?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          additional_materials?: Json | null
          applicant_id?: string
          created_at?: string
          id?: string
          include_profile?: boolean
          message?: string | null
          opportunity_id?: string
          portfolio_url?: string | null
          resume_url?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          id: string
          inviter_id: string
          personal_note: string | null
          token: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          id?: string
          inviter_id: string
          personal_note?: string | null
          token?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          id?: string
          inviter_id?: string
          personal_note?: string | null
          token?: string
        }
        Relationships: []
      }
      post_groups: {
        Row: {
          created_at: string
          group_id: string
          post_id: string
        }
        Insert: {
          created_at?: string
          group_id: string
          post_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_groups_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_recipients: {
        Row: {
          created_at: string
          id: string
          post_id: string
          recipient_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          recipient_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_recipients_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          content: string
          created_at: string
          id: string
          author_group_id: string | null
          author_identity: string
          image_position_x: number | null
          image_position_y: number | null
          image_positions: Json | null
          image_zoom: number | null
          image_url: string | null
          image_urls: string[] | null
          link_title: string | null
          link_url: string | null
          updated_at: string
          user_id: string
          visibility: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          author_group_id?: string | null
          author_identity?: string
          image_position_x?: number | null
          image_position_y?: number | null
          image_positions?: Json | null
          image_zoom?: number | null
          image_url?: string | null
          image_urls?: string[] | null
          link_title?: string | null
          link_url?: string | null
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          author_group_id?: string | null
          author_identity?: string
          image_position_x?: number | null
          image_position_y?: number | null
          image_positions?: Json | null
          image_zoom?: number | null
          image_url?: string | null
          image_urls?: string[] | null
          link_title?: string | null
          link_url?: string | null
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      profile_flipbook: {
        Row: {
          caption: string | null
          content: string | null
          content_type: string
          created_at: string
          display_order: number
          id: string
          image_url: string | null
          user_id: string
        }
        Insert: {
          caption?: string | null
          content?: string | null
          content_type?: string
          created_at?: string
          display_order?: number
          id?: string
          image_url?: string | null
          user_id: string
        }
        Update: {
          caption?: string | null
          content?: string | null
          content_type?: string
          created_at?: string
          display_order?: number
          id?: string
          image_url?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profile_views: {
        Row: {
          id: string
          viewed_at: string
          viewed_profile_id: string
          viewer_id: string
        }
        Insert: {
          id?: string
          viewed_at?: string
          viewed_profile_id: string
          viewer_id: string
        }
        Update: {
          id?: string
          viewed_at?: string
          viewed_profile_id?: string
          viewer_id?: string
        }
        Relationships: []
      }
      community_introductions: {
        Row: { user_id: string; favorite_movie: string | null; favorite_artist: string | null; dream_project: string | null; proud_of: string | null; created_at: string; updated_at: string }
        Insert: { user_id: string; favorite_movie?: string | null; favorite_artist?: string | null; dream_project?: string | null; proud_of?: string | null; created_at?: string; updated_at?: string }
        Update: { user_id?: string; favorite_movie?: string | null; favorite_artist?: string | null; dream_project?: string | null; proud_of?: string | null; created_at?: string; updated_at?: string }
        Relationships: []
      }
      profiles: {
        Row: {
          activity_score: number
          avatar_url: string | null
          badges: string[] | null
          bio: string | null
          cover_url: string | null
          created_at: string
          display_name: string | null
          hidden_from_public: boolean
          dream_project: string | null
          proud_of: string | null
          email: string
          anonymous_event_rsvps: boolean
          email_notifications: boolean | null
          jobs_email_frequency: string
          favorite_artist: string | null
          favorite_movie: string | null
          favorite_song: string | null
          gear_list: string[] | null
          goals: string[]
          graduation_status: string | null
          graduation_year: number | null
          has_completed_tour: boolean
          headline: string | null
          id: string
          instagram_url: string | null
          location: string | null
          message_privacy: string
          onboarding_completed_at: string | null
          plan_type: string
          preview_survey_completed_at: string | null
          preview_survey_goal: string | null
          preview_survey_role: string | null
          preview_survey_school: string | null
          primary_discipline: string | null
          referred_by: string | null
          representation: string | null
          role: string | null
          secondary_disciplines: string[]
          show_gear_list: boolean
          show_representation: boolean
          show_union_status: boolean
          skills: string[] | null
          stage_name: string | null
          stripe_customer_id: string | null
          union_status: string | null
          updated_at: string
          user_id: string
          vouch_count: number
          watchlist_public: boolean
          website_url: string | null
          why_artist: string | null
        }
        Insert: {
          activity_score?: number
          avatar_url?: string | null
          badges?: string[] | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          display_name?: string | null
          dream_project?: string | null
          proud_of?: string | null
          email: string
          anonymous_event_rsvps?: boolean
          email_notifications?: boolean | null
          jobs_email_frequency?: string
          favorite_artist?: string | null
          favorite_movie?: string | null
          watchlist_public?: boolean
          favorite_song?: string | null
          gear_list?: string[] | null
          goals?: string[]
          graduation_status?: string | null
          graduation_year?: number | null
          has_completed_tour?: boolean
          headline?: string | null
          id?: string
          instagram_url?: string | null
          location?: string | null
          message_privacy?: string
          onboarding_completed_at?: string | null
          plan_type?: string
          preview_survey_completed_at?: string | null
          preview_survey_goal?: string | null
          preview_survey_role?: string | null
          preview_survey_school?: string | null
          primary_discipline?: string | null
          referred_by?: string | null
          representation?: string | null
          role?: string | null
          secondary_disciplines?: string[]
          show_gear_list?: boolean
          show_representation?: boolean
          show_union_status?: boolean
          skills?: string[] | null
          stage_name?: string | null
          stripe_customer_id?: string | null
          union_status?: string | null
          updated_at?: string
          user_id: string
          vouch_count?: number
          website_url?: string | null
          why_artist?: string | null
        }
        Update: {
          activity_score?: number
          avatar_url?: string | null
          badges?: string[] | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string
          display_name?: string | null
          dream_project?: string | null
          proud_of?: string | null
          email?: string
          anonymous_event_rsvps?: boolean
          email_notifications?: boolean | null
          jobs_email_frequency?: string
          favorite_artist?: string | null
          favorite_movie?: string | null
          favorite_song?: string | null
          gear_list?: string[] | null
          goals?: string[]
          graduation_status?: string | null
          graduation_year?: number | null
          has_completed_tour?: boolean
          headline?: string | null
          id?: string
          instagram_url?: string | null
          location?: string | null
          message_privacy?: string
          onboarding_completed_at?: string | null
          plan_type?: string
          preview_survey_completed_at?: string | null
          preview_survey_goal?: string | null
          preview_survey_role?: string | null
          preview_survey_school?: string | null
          primary_discipline?: string | null
          referred_by?: string | null
          representation?: string | null
          role?: string | null
          secondary_disciplines?: string[]
          show_gear_list?: boolean
          show_representation?: boolean
          show_union_status?: boolean
          skills?: string[] | null
          stage_name?: string | null
          stripe_customer_id?: string | null
          union_status?: string | null
          updated_at?: string
          user_id?: string
          vouch_count?: number
          watchlist_public?: boolean
          website_url?: string | null
          why_artist?: string | null
        }
        Relationships: []
      }
      project_credit_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          id: string
          inviter_id: string
          project_id: string
          role_name: string
          status: string
          token: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          id?: string
          inviter_id: string
          project_id: string
          role_name: string
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          id?: string
          inviter_id?: string
          project_id?: string
          role_name?: string
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_group_chats: {
        Row: {
          created_at: string
          id: string
          name: string
          project_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          project_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_group_chats_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_groups: {
        Row: {
          created_at: string
          group_id: string
          project_id: string
        }
        Insert: {
          created_at?: string
          group_id: string
          project_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_groups_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_recipients: {
        Row: {
          created_at: string
          id: string
          project_id: string
          recipient_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          recipient_id: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_recipients_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_invitations: {
        Row: {
          created_at: string
          id: string
          project_role_id: string
          receiver_id: string
          sender_id: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          project_role_id: string
          receiver_id: string
          sender_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          project_role_id?: string
          receiver_id?: string
          sender_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_invitations_project_role_id_fkey"
            columns: ["project_role_id"]
            isOneToOne: false
            referencedRelation: "project_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          id: string
          joined_at: string
          project_id: string
          role: string | null
          user_id: string
        }
        Insert: {
          id?: string
          joined_at?: string
          project_id: string
          role?: string | null
          user_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          project_id?: string
          role?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_links: {
        Row: {
          created_at: string
          id: string
          project_id: string
          title: string
          url: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          title: string
          url: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          title?: string
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_links_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_photos: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          image_url: string
          project_id: string
          user_id: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          image_url: string
          project_id: string
          user_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          image_url?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_photos_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_roles: {
        Row: {
          assigned_user_id: string | null
          created_at: string
          id: string
          project_id: string
          role_name: string
          updated_at: string
        }
        Insert: {
          assigned_user_id?: string | null
          created_at?: string
          id?: string
          project_id: string
          role_name: string
          updated_at?: string
        }
        Update: {
          assigned_user_id?: string | null
          created_at?: string
          id?: string
          project_id?: string
          role_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_roles_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          author_group_id: string | null
          author_identity: string
          category: string | null
          company_id: string | null
          created_at: string
          creator_id: string
          description: string | null
          end_date: string | null
          google_drive_url: string | null
          header_image_url: string | null
          id: string
          is_public: boolean | null
          link_title: string | null
          link_url: string | null
          main_image_url: string | null
          post_approval_required: boolean
          slug: string
          start_date: string | null
          status: string | null
          title: string
          updated_at: string
          visibility: string
        }
        Insert: {
          author_group_id?: string | null
          author_identity?: string
          category?: string | null
          company_id?: string | null
          created_at?: string
          creator_id: string
          description?: string | null
          end_date?: string | null
          google_drive_url?: string | null
          header_image_url?: string | null
          id?: string
          is_public?: boolean | null
          link_title?: string | null
          link_url?: string | null
          main_image_url?: string | null
          post_approval_required?: boolean
          slug?: string
          start_date?: string | null
          status?: string | null
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          author_group_id?: string | null
          author_identity?: string
          category?: string | null
          company_id?: string | null
          created_at?: string
          creator_id?: string
          description?: string | null
          end_date?: string | null
          google_drive_url?: string | null
          header_image_url?: string | null
          id?: string
          is_public?: boolean | null
          link_title?: string | null
          link_url?: string | null
          main_image_url?: string | null
          post_approval_required?: boolean
          slug?: string
          start_date?: string | null
          status?: string | null
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      resources: {
        Row: {
          category: string
          created_at: string
          description: string
          display_order: number
          education_type: string | null
          id: string
          industry: string
          is_active: boolean
          is_education: boolean
          name: string
          updated_at: string
          url: string
        }
        Insert: {
          category?: string
          created_at?: string
          description?: string
          display_order?: number
          education_type?: string | null
          id?: string
          industry?: string
          is_active?: boolean
          is_education?: boolean
          name: string
          updated_at?: string
          url: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          display_order?: number
          education_type?: string | null
          id?: string
          industry?: string
          is_active?: boolean
          is_education?: boolean
          name?: string
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      role_applications: {
        Row: {
          applicant_id: string
          created_at: string
          id: string
          include_profile: boolean
          message: string
          project_role_id: string
          reel_url: string | null
          resume_url: string | null
          status: string
          updated_at: string
        }
        Insert: {
          applicant_id: string
          created_at?: string
          id?: string
          include_profile?: boolean
          message: string
          project_role_id: string
          reel_url?: string | null
          resume_url?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          applicant_id?: string
          created_at?: string
          id?: string
          include_profile?: boolean
          message?: string
          project_role_id?: string
          reel_url?: string | null
          resume_url?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_applications_project_role_id_fkey"
            columns: ["project_role_id"]
            isOneToOne: false
            referencedRelation: "project_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_films: {
        Row: {
          film_id: string
          id: string
          saved_at: string
          user_id: string
        }
        Insert: {
          film_id: string
          id?: string
          saved_at?: string
          user_id: string
        }
        Update: {
          film_id?: string
          id?: string
          saved_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_films_film_id_fkey"
            columns: ["film_id"]
            isOneToOne: false
            referencedRelation: "film_metrics"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_items: {
        Row: {
          id: string
          item_id: string | null
          item_metadata: Json | null
          item_title: string
          item_type: string
          item_url: string | null
          saved_at: string
          user_id: string
        }
        Insert: {
          id?: string
          item_id?: string | null
          item_metadata?: Json | null
          item_title: string
          item_type: string
          item_url?: string | null
          saved_at?: string
          user_id: string
        }
        Update: {
          id?: string
          item_id?: string | null
          item_metadata?: Json | null
          item_title?: string
          item_type?: string
          item_url?: string | null
          saved_at?: string
          user_id?: string
        }
        Relationships: []
      }
      saved_projects: {
        Row: {
          id: string
          project_id: string
          saved_at: string
          user_id: string
        }
        Insert: {
          id?: string
          project_id: string
          saved_at?: string
          user_id: string
        }
        Update: {
          id?: string
          project_id?: string
          saved_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_projects_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_shows: {
        Row: {
          attended: boolean
          attended_at: string | null
          id: string
          notes: string | null
          remind_closing: boolean | null
          remind_ticket_release: boolean | null
          saved_at: string
          show_id: string
          user_id: string
        }
        Insert: {
          attended?: boolean
          attended_at?: string | null
          id?: string
          notes?: string | null
          remind_closing?: boolean | null
          remind_ticket_release?: boolean | null
          saved_at?: string
          show_id: string
          user_id: string
        }
        Update: {
          attended?: boolean
          attended_at?: string | null
          id?: string
          notes?: string | null
          remind_closing?: boolean | null
          remind_ticket_release?: boolean | null
          saved_at?: string
          show_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_shows_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "nyc_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      show_reminders: {
        Row: {
          created_at: string
          id: string
          is_sent: boolean | null
          remind_date: string | null
          reminder_type: string
          show_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_sent?: boolean | null
          remind_date?: string | null
          reminder_type: string
          show_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_sent?: boolean | null
          remind_date?: string | null
          reminder_type?: string
          show_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_reminders_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "nyc_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      show_teammates: {
        Row: {
          created_at: string
          id: string
          role_description: string | null
          show_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role_description?: string | null
          show_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role_description?: string | null
          show_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_teammates_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "nyc_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      show_tips: {
        Row: {
          content: string
          created_at: string
          helpful_count: number | null
          id: string
          show_id: string
          tip_type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          helpful_count?: number | null
          id?: string
          show_id: string
          tip_type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          helpful_count?: number | null
          id?: string
          show_id?: string
          tip_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_tips_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "nyc_shows"
            referencedColumns: ["id"]
          },
        ]
      }
      showcase_profiles: {
        Row: {
          bio_override: string | null
          created_at: string
          display_order: number | null
          first_name: string | null
          headshot_url: string | null
          id: string
          is_active: boolean
          last_name: string | null
          program_name: string
          program_slug: string
          reel_url: string | null
          resume_url: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          bio_override?: string | null
          created_at?: string
          display_order?: number | null
          first_name?: string | null
          headshot_url?: string | null
          id?: string
          is_active?: boolean
          last_name?: string | null
          program_name: string
          program_slug: string
          reel_url?: string | null
          resume_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bio_override?: string | null
          created_at?: string
          display_order?: number | null
          first_name?: string | null
          headshot_url?: string | null
          id?: string
          is_active?: boolean
          last_name?: string | null
          program_name?: string
          program_slug?: string
          reel_url?: string | null
          resume_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      showcase_programs: {
        Row: {
          cover_image_url: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      streaming_content: {
        Row: {
          content_type: string
          created_at: string
          description: string | null
          genre: string | null
          id: string
          is_active: boolean | null
          platform: string
          poster_url: string | null
          rating: number | null
          release_year: number | null
          title: string
          updated_at: string
          watch_url: string | null
        }
        Insert: {
          content_type?: string
          created_at?: string
          description?: string | null
          genre?: string | null
          id?: string
          is_active?: boolean | null
          platform: string
          poster_url?: string | null
          rating?: number | null
          release_year?: number | null
          title: string
          updated_at?: string
          watch_url?: string | null
        }
        Update: {
          content_type?: string
          created_at?: string
          description?: string | null
          genre?: string | null
          id?: string
          is_active?: boolean | null
          platform?: string
          poster_url?: string | null
          rating?: number | null
          release_year?: number | null
          title?: string
          updated_at?: string
          watch_url?: string | null
        }
        Relationships: []
      }
      studio_comments: {
        Row: {
          content: string
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "studio_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_posts: {
        Row: {
          content: string | null
          created_at: string
          id: string
          image_url: string | null
          studio_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          content?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          studio_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          studio_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_posts_studio_id_fkey"
            columns: ["studio_id"]
            isOneToOne: false
            referencedRelation: "studios"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: { id: string; school_key: string; name: string }
        Insert: { id?: string; school_key: string; name: string }
        Update: { id?: string; school_key?: string; name?: string }
        Relationships: []
      }
      department_badge_aliases: {
        Row: { badge_key: string; studio_id: string }
        Insert: { badge_key: string; studio_id: string }
        Update: { badge_key?: string; studio_id?: string }
        Relationships: []
      }
      profile_departments: {
        Row: { user_id: string; studio_id: string }
        Insert: { user_id: string; studio_id: string }
        Update: { user_id?: string; studio_id?: string }
        Relationships: []
      }
      studios: {
        Row: {
          badge_tag: string | null
          school_id: string
          created_at: string
          description: string | null
          icon: string | null
          id: string
          name: string
        }
        Insert: {
          badge_tag?: string | null
          school_id: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name: string
        }
        Update: {
          badge_tag?: string | null
          school_id?: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      tickets: {
        Row: {
          amount_paid: number | null
          attendee_email: string | null
          attendee_name: string | null
          attendee_role: string | null
          checked_in_at: string | null
          checked_in_by: string | null
          confirmation_email_last_error: string | null
          confirmation_email_provider_id: string | null
          confirmation_email_send_started_at: string | null
          confirmation_email_sent_at: string | null
          created_at: string
          event_id: string
          expired_at: string | null
          id: string
          quantity: number
          refunded_amount: number
          refunded_at: string | null
          source: string
          status: string
          stripe_customer_email: string | null
          stripe_payment_intent_id: string | null
          stripe_session_id: string | null
          ticket_code: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_paid?: number | null
          attendee_email?: string | null
          attendee_name?: string | null
          attendee_role?: string | null
          checked_in_at?: string | null
          checked_in_by?: string | null
          confirmation_email_last_error?: string | null
          confirmation_email_provider_id?: string | null
          confirmation_email_send_started_at?: string | null
          confirmation_email_sent_at?: string | null
          created_at?: string
          event_id: string
          expired_at?: string | null
          id?: string
          quantity?: number
          refunded_amount?: number
          refunded_at?: string | null
          source?: string
          status?: string
          stripe_customer_email?: string | null
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          ticket_code?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_paid?: number | null
          attendee_email?: string | null
          attendee_name?: string | null
          attendee_role?: string | null
          checked_in_at?: string | null
          checked_in_by?: string | null
          confirmation_email_last_error?: string | null
          confirmation_email_provider_id?: string | null
          confirmation_email_send_started_at?: string | null
          confirmation_email_sent_at?: string | null
          created_at?: string
          event_id?: string
          expired_at?: string | null
          id?: string
          quantity?: number
          refunded_amount?: number
          refunded_at?: string | null
          source?: string
          status?: string
          stripe_customer_email?: string | null
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          ticket_code?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tickets_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      tip_votes: {
        Row: {
          created_at: string
          id: string
          tip_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          tip_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          tip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tip_votes_tip_id_fkey"
            columns: ["tip_id"]
            isOneToOne: false
            referencedRelation: "show_tips"
            referencedColumns: ["id"]
          },
        ]
      }
      user_engagement: {
        Row: {
          connections_made: number
          created_at: string
          date: string
          id: string
          messages_received: number
          messages_sent: number
          profile_views: number
          story_views: number
          updated_at: string
          user_id: string
        }
        Insert: {
          connections_made?: number
          created_at?: string
          date?: string
          id?: string
          messages_received?: number
          messages_sent?: number
          profile_views?: number
          story_views?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          connections_made?: number
          created_at?: string
          date?: string
          id?: string
          messages_received?: number
          messages_sent?: number
          profile_views?: number
          story_views?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_films: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          is_anonymous: boolean | null
          link_url: string
          poster_url: string | null
          submitted_by: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          is_anonymous?: boolean | null
          link_url: string
          poster_url?: string | null
          submitted_by: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          is_anonymous?: boolean | null
          link_url?: string
          poster_url?: string | null
          submitted_by?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_media: {
        Row: {
          cover_url: string | null
          created_at: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          mime_type: string
          position_x: number | null
          position_y: number | null
          updated_at: string
          user_id: string
          visibility: string
        }
        Insert: {
          cover_url?: string | null
          created_at?: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          mime_type: string
          position_x?: number | null
          position_y?: number | null
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          mime_type?: string
          position_x?: number | null
          position_y?: number | null
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      user_music_shows: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          is_anonymous: boolean | null
          is_free: boolean | null
          poster_url: string | null
          show_date: string | null
          show_type: string
          submitted_by: string
          ticket_url: string | null
          title: string
          updated_at: string
          venue: string | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          is_anonymous?: boolean | null
          is_free?: boolean | null
          poster_url?: string | null
          show_date?: string | null
          show_type?: string
          submitted_by: string
          ticket_url?: string | null
          title: string
          updated_at?: string
          venue?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean | null
          is_anonymous?: boolean | null
          is_free?: boolean | null
          poster_url?: string | null
          show_date?: string | null
          show_type?: string
          submitted_by?: string
          ticket_url?: string | null
          title?: string
          updated_at?: string
          venue?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vouches: {
        Row: {
          created_at: string
          id: string
          message: string | null
          vouched_for_id: string
          voucher_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          vouched_for_id: string
          voucher_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          vouched_for_id?: string
          voucher_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      companies_browse: {
        Row: {
          brand_accent_color: string | null
          brand_primary_color: string | null
          brand_text_color: string | null
          cover_image_url: string | null
          description: string | null
          fun_facts: Json
          id: string
          is_owner: boolean | null
          location: string | null
          logo_url: string | null
          mission: string | null
          name: string
          tagline: string | null
          website_url: string | null
        }
        Relationships: []
      }
      projects_browse: {
        Row: {
          author_group_id: string | null
          author_identity: string | null
          category: string | null
          created_at: string
          creator_id: string | null
          description: string | null
          end_date: string | null
          header_image_url: string | null
          id: string
          link_title: string | null
          link_url: string | null
          main_image_url: string | null
          slug: string
          start_date: string | null
          status: string | null
          title: string
          visibility: string
        }
        Relationships: []
      }
      show_teammates_browse: {
        Row: {
          created_at: string
          id: string
          role_description: string | null
          show_id: string
          user_id: string
        }
        Relationships: []
      }
      show_tips_browse: {
        Row: {
          content: string
          created_at: string
          helpful_count: number | null
          id: string
          show_id: string
          tip_type: string
          updated_at: string
          user_id: string
        }
        Relationships: []
      }
      studio_comments_browse: {
        Row: {
          content: string
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        Relationships: []
      }
      studio_posts_browse: {
        Row: {
          content: string | null
          created_at: string
          id: string
          image_url: string | null
          studio_id: string
          updated_at: string
          user_id: string
        }
        Relationships: []
      }
      studios_browse: {
        Row: {
          badge_tag: string | null
          school_id: string | null
          created_at: string
          description: string | null
          icon: string | null
          id: string
          name: string
        }
        Relationships: []
      }
      nyc_shows_browse: {
        Row: {
          accessibility_features: string[] | null
          badges: string[] | null
          borough: string
          category: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          is_anonymous: boolean | null
          is_owner: boolean | null
          lottery_info: string | null
          official_url: string | null
          poster_url: string | null
          price_tier: string
          run_end: string | null
          run_start: string | null
          rush_policy: string | null
          show_times: string | null
          show_type: string
          title: string
          updated_at: string
          venue: string
        }
        Relationships: []
      }
      profiles_public: {
        Row: {
          activity_score: number | null
          avatar_url: string | null
          badges: string[] | null
          bio: string | null
          cover_url: string | null
          created_at: string | null
          display_name: string | null
          dream_project: string | null
          proud_of: string | null
          favorite_artist: string | null
          favorite_movie: string | null
          favorite_song: string | null
          gear_list_display: string[] | null
          graduation_status: string | null
          graduation_year: number | null
          headline: string | null
          id: string | null
          instagram_url: string | null
          location: string | null
          primary_discipline: string | null
          representation: string | null
          role: string | null
          secondary_disciplines: string[] | null
          show_gear_list: boolean | null
          show_representation: boolean | null
          show_union_status: boolean | null
          skills: string[] | null
          stage_name: string | null
          union_status: string | null
          updated_at: string | null
          user_id: string | null
          vouch_count: number | null
          watchlist_public: boolean | null
          website_url: string | null
          why_artist: string | null
        }
        Insert: {
          activity_score?: number | null
          avatar_url?: string | null
          badges?: string[] | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string | null
          display_name?: string | null
          favorite_artist?: string | null
          favorite_movie?: string | null
          favorite_song?: string | null
          gear_list_display?: never
          graduation_status?: string | null
          graduation_year?: number | null
          headline?: string | null
          id?: string | null
          instagram_url?: string | null
          location?: string | null
          primary_discipline?: string | null
          representation?: never
          role?: string | null
          secondary_disciplines?: string[] | null
          show_gear_list?: boolean | null
          show_representation?: boolean | null
          show_union_status?: boolean | null
          skills?: string[] | null
          stage_name?: string | null
          union_status?: never
          updated_at?: string | null
          user_id?: string | null
          vouch_count?: number | null
          website_url?: string | null
          why_artist?: string | null
        }
        Update: {
          activity_score?: number | null
          avatar_url?: string | null
          badges?: string[] | null
          bio?: string | null
          cover_url?: string | null
          created_at?: string | null
          display_name?: string | null
          favorite_artist?: string | null
          favorite_movie?: string | null
          favorite_song?: string | null
          gear_list_display?: never
          graduation_status?: string | null
          graduation_year?: number | null
          headline?: string | null
          id?: string | null
          instagram_url?: string | null
          location?: string | null
          primary_discipline?: string | null
          representation?: never
          role?: string | null
          secondary_disciplines?: string[] | null
          show_gear_list?: boolean | null
          show_representation?: boolean | null
          show_union_status?: boolean | null
          skills?: string[] | null
          stage_name?: string | null
          union_status?: never
          updated_at?: string | null
          user_id?: string | null
          vouch_count?: number | null
          website_url?: string | null
          why_artist?: string | null
        }
        Relationships: []
      }
      user_films_browse: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          is_anonymous: boolean | null
          is_owner: boolean | null
          link_url: string
          poster_url: string | null
          title: string
          updated_at: string
        }
        Relationships: []
      }
      user_music_shows_browse: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean | null
          is_anonymous: boolean | null
          is_free: boolean | null
          is_owner: boolean | null
          poster_url: string | null
          show_date: string | null
          show_type: string
          ticket_url: string | null
          title: string
          updated_at: string
          venue: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      resolve_department_badge: {
        Args: { p_badge: string }
        Returns: string | null
      }
      get_department_member_ids: {
        Args: { p_studio_id: string }
        Returns: { user_id: string }[]
      }
      submit_jobs_role_application: {
        Args: { p_role_id: string; p_message: string; p_reel_url: string | null; p_resume_url: string | null; p_include_profile: boolean }
        Returns: string
      }
      accept_jobs_role_application: {
        Args: { p_application_id: string }
        Returns: string
      }
      get_landing_track_cards: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          content: string
          created_at: string
          creator_name: string
          creator_avatar: string | null
          creator_headline: string | null
          creator_role: string | null
          graduation_year: number | null
          is_profile_highlight: boolean
        }[]
      }
      get_landing_public_posts: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          content: string
          created_at: string
          creator_name: string
          creator_avatar: string | null
          creator_headline: string | null
          creator_role: string | null
          graduation_year: number | null
        }[]
      }
      get_company_project_browse: {
        Args: { _company_id: string; _project_id: string }
        Returns: {
          category: string | null
          created_at: string
          description: string | null
          end_date: string | null
          header_image_url: string | null
          id: string
          link_title: string | null
          link_url: string | null
          main_image_url: string | null
          slug: string
          start_date: string | null
          status: string | null
          title: string
        }[]
      }
      get_company_projects_browse: {
        Args: { _company_id: string }
        Returns: {
          category: string | null
          created_at: string
          description: string | null
          end_date: string | null
          header_image_url: string | null
          id: string
          link_title: string | null
          link_url: string | null
          main_image_url: string | null
          slug: string
          start_date: string | null
          status: string | null
          title: string
        }[]
      }
      get_project_member_details: {
        Args: { _project_id: string }
        Returns: {
          company_id: string | null
          google_drive_url: string | null
          is_public: boolean | null
          post_approval_required: boolean
          updated_at: string
        }[]
      }
      get_company_management_context: {
        Args: { _company_id: string; _staff_token?: string | null }
        Returns: { owner_user_id: string | null }[]
      }
      get_company_photos_browse: {
        Args: { _company_id: string }
        Returns: {
          caption: string | null
          id: string
          image_url: string
        }[]
      }
      get_credit_vouch_state: {
        Args: { _credit_id: string }
        Returns: {
          has_vouched: boolean
          vouch_count: number
        }[]
      }
      accept_project_credit_invite: { Args: { _token: string }; Returns: Json }
      add_project_member_by_email: {
        Args: {
          target_email: string
          target_project_id: string
          target_role?: string
        }
        Returns: undefined
      }
      approve_company_account_request: {
        Args: { _admin_notes?: string; _request_id: string }
        Returns: string
      }
      bump_activity_score: {
        Args: { _delta: number; _user_id: string }
        Returns: undefined
      }
      can_view_post: {
        Args: { post_row: Database["public"]["Tables"]["posts"]["Row"] }
        Returns: boolean
      }
      claim_invites_on_signup: {
        Args: { _credit_token?: string; _platform_token?: string }
        Returns: Json
      }
      claim_group_member_invites_for_user: {
        Args: { _user_id?: string }
        Returns: number
      }
      create_group_member_invites: {
        Args: {
          _emails: string[]
          _group_id: string
          _membership_status_on_accept?: string
          _note?: string
        }
        Returns: Json
      }
      consume_job_credit: { Args: { _user_id: string }; Returns: boolean }
      create_platform_invite: {
        Args: { _email: string; _note?: string }
        Returns: Json
      }
      create_project_credit_invite: {
        Args: { _email: string; _project_id: string; _role_name: string }
        Returns: Json
      }
      deny_company_account_request: {
        Args: { _admin_notes?: string; _request_id: string }
        Returns: undefined
      }
      finalize_company_account_approval: {
        Args: {
          _admin_notes?: string
          _new_owner_id: string
          _request_id: string
        }
        Returns: string
      }
      generate_ticket_code: { Args: never; Returns: string }
      get_admin_ticket_revenue_totals: {
        Args: Record<PropertyKey, never>
        Returns: {
          event_id: string
          event_title: string
          event_date: string
          creator_user_id: string
          creator_name: string | null
          creator_email: string | null
          tickets_sold: number
          gross_revenue: number
          refunds: number
          net_revenue: number
        }[]
      }
      get_public_event_ticket_attendees: {
        Args: { target_event_id: string }
        Returns: {
          id: string
          event_id: string
          user_id: string | null
          name: string
          avatar_url: string | null
          created_at: string
          is_anonymous: boolean | null
        }[]
      }
      get_2nd_degree_connections: {
        Args: { target_user_id: string }
        Returns: {
          user_id: string
        }[]
      }
      get_company_staff_ids: {
        Args: { _company_id: string }
        Returns: {
          user_id: string
        }[]
      }
      get_company_staff_access_managed: {
        Args: { _company_id: string; _staff_token?: string | null }
        Returns: {
          email: string
          staff_name: string | null
        }[]
      }
      get_company_team_browse: {
        Args: { _company_id: string }
        Returns: {
          avatar_url: string | null
          display_name: string
          member_key: string | null
          role: string | null
          stage_name: string | null
        }[]
      }
      get_company_team_member_browse: {
        Args: { _company_id: string; _member_key: string }
        Returns: {
          avatar_url: string | null
          bio: string | null
          cover_url: string | null
          display_name: string
          headline: string | null
          instagram_url: string | null
          location: string | null
          role: string | null
          skills: string[] | null
          stage_name: string | null
          website_url: string | null
        }[]
      }
      get_group_active_admin_user_ids: {
        Args: { _group_id: string }
        Returns: {
          user_id: string
        }[]
      }
      get_message_privacy: { Args: { target_user_id: string }; Returns: string }
      get_mutual_connections: {
        Args: { target_user_id: string }
        Returns: {
          user_id: string
        }[]
      }
      get_my_faculty_group: {
        Args: never
        Returns: {
          id: string
          name: string
          slug: string
        }[]
      }
      get_group_active_member_count: {
        Args: { _group_id: string }
        Returns: number
      }
      can_message_through_group: {
        Args: { _target_user: string }
        Returns: boolean
      }
      request_group_membership: {
        Args: { _group_id: string }
        Returns: string
      }
      get_discoverable_groups: {
        Args: never
        Returns: { id: string; slug: string; name: string; description: string | null }[]
      }
      get_my_groups: {
        Args: never
        Returns: {
          id: string
          is_faculty: boolean
          name: string
          slug: string
        }[]
      }
      get_my_scoped_admin_groups: {
        Args: never
        Returns: {
          id: string
          name: string
          slug: string
        }[]
      }
      add_group_admin_by_email: {
        Args: { _email: string; _group_id: string }
        Returns: Database["public"]["Tables"]["group_admins"]["Row"]
      }
      admin_create_group: {
        Args: {
          _description?: string
          _initial_admin_email?: string
          _name: string
          _slug: string
        }
        Returns: Json
      }
      admin_list_groups: {
        Args: never
        Returns: {
          active_admin_count: number
          active_member_count: number
          created_at: string
          description: string | null
          id: string
          name: string
          slug: string
          updated_at: string
        }[]
      }
      admin_update_group: {
        Args: {
          _description?: string
          _group_id: string
          _name: string
          _slug: string
        }
        Returns: Json
      }
      update_group_directory_listing: {
        Args: { _group_id: string; _is_listed: boolean }
        Returns: boolean
      }
      get_profile_attendance: {
        Args: { _user_id: string }
        Returns: {
          description: string
          event_date: string
          id: string
          image_url: string
          kind: string
          location: string
          source: string
          title: string
        }[]
      }
      get_profile_pronouns_settings: {
        Args: never
        Returns: {
          pronouns: string
          show_pronouns: boolean
        }[]
      }
      get_public_event_rsvps: {
        Args: { target_event_id: string }
        Returns: {
          created_at: string
          event_id: string
          id: string
          is_anonymous: boolean
          name: string
          role_type: string
          status: string
          user_id: string
        }[]
      }
      get_public_group_authors: {
        Args: { _group_ids: string[] }
        Returns: {
          id: string
          name: string
        }[]
      }
      get_public_profiles: {
        Args: { _user_ids: string[] }
        Returns: {
          avatar_url: string
          badges: string[]
          bio: string
          cover_url: string
          display_name: string
          graduation_status: string
          graduation_year: number
          headline: string
          instagram_url: string
          location: string
          pronouns: string
          role: string
          skills: string[]
          stage_name: string
          user_id: string
          website_url: string
        }[]
      }
      get_group_activity_insights: {
        Args: { _group_id: string }
        Returns: {
          accepted_invites: number
          active_members: number
          alumni_count: number
          content_count: number
          invite_acceptance_percent: number
          pending_invites: number
          pending_requests: number
          recent_activity_count: number
          student_count: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_email: { Args: { _email: string }; Returns: boolean }
      is_group_faculty: {
        Args: { _group: string; _user: string }
        Returns: boolean
      }
      is_scoped_group_admin: {
        Args: { _group: string; _user: string }
        Returns: boolean
      }
      is_group_member: {
        Args: { _group: string; _user: string }
        Returns: boolean
      }
      remove_group_admin: { Args: { _admin_id: string }; Returns: undefined }
      update_group_member_posting: {
        Args: { _group_id: string; _members_can_post: boolean }
        Returns: undefined
      }
      mark_show_attended: { Args: { _show_id: string }; Returns: undefined }
      update_profile_pronouns_settings: {
        Args: { _pronouns: string; _show_pronouns: boolean }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
