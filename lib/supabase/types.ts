export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type DeliverableStatus = 'draft' | 'processing' | 'ready' | 'paid' | 'disputed' | 'archived';
export type TokenStatus = 'active' | 'revoked' | 'expired';

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          auth_user_id: string;
          email: string;
          full_name: string | null;
          razorpay_account_verified: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          auth_user_id: string;
          email: string;
          full_name?: string | null;
          razorpay_account_verified?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          auth_user_id?: string;
          email?: string;
          full_name?: string | null;
          razorpay_account_verified?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      deliverables: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          amount_cents: number;
          currency: string;
          client_email?: string | null;
          share_slug: string;
          preview_file_key: string | null;
          raw_file_key: string;
          master_file_key?: string;
          status: DeliverableStatus;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          amount_cents: number;
          currency?: string;
          client_email?: string | null;
          share_slug: string;
          preview_file_key?: string | null;
          raw_file_key: string;
          master_file_key?: string;
          status?: DeliverableStatus;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          amount_cents?: number;
          currency?: string;
          client_email?: string | null;
          share_slug?: string;
          preview_file_key?: string | null;
          raw_file_key?: string;
          master_file_key?: string;
          status?: DeliverableStatus;
          created_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          deliverable_id: string;
          razorpay_payment_id: string;
          client_email: string | null;
          amount_cents: number;
          platform_fee_cents?: number | null;
          payout_amount_cents?: number | null;
          payout_eligible_at?: string | null;
          status: string;
          payout_status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          deliverable_id: string;
          razorpay_payment_id: string;
          client_email?: string | null;
          amount_cents: number;
          platform_fee_cents?: number | null;
          payout_amount_cents?: number | null;
          payout_eligible_at?: string | null;
          status?: string;
          payout_status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          deliverable_id?: string;
          razorpay_payment_id?: string;
          client_email?: string | null;
          amount_cents?: number;
          platform_fee_cents?: number | null;
          payout_amount_cents?: number | null;
          payout_eligible_at?: string | null;
          status?: string;
          payout_status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      processed_webhook_events: {
        Row: {
          event_id: string;
          event_type: string;
          processed_at: string;
        };
        Insert: {
          event_id: string;
          event_type: string;
          processed_at?: string;
        };
        Update: {
          event_id?: string;
          event_type?: string;
          processed_at?: string;
        };
        Relationships: [];
      };
      download_tokens: {
        Row: {
          id: string;
          deliverable_id: string;
          client_email: string;
          token_hash: string;
          download_count: number;
          max_downloads: number;
          status: TokenStatus;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          deliverable_id: string;
          client_email: string;
          token_hash: string;
          download_count?: number;
          max_downloads?: number;
          status?: TokenStatus;
          expires_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          deliverable_id?: string;
          client_email?: string;
          token_hash?: string;
          download_count?: number;
          max_downloads?: number;
          status?: TokenStatus;
          expires_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      email_outbox: {
        Row: {
          id: string;
          recipient_email: string;
          template_type: string;
          payload: Json;
          status: string;
          retry_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          recipient_email: string;
          template_type: string;
          payload: Json;
          status?: string;
          retry_count?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          recipient_email?: string;
          template_type?: string;
          payload?: Json;
          status?: string;
          retry_count?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      disputes: {
        Row: {
          id: string;
          deliverable_id: string;
          reason: string;
          resolved: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          deliverable_id: string;
          reason: string;
          resolved?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          deliverable_id?: string;
          reason?: string;
          resolved?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      deliverable_status: DeliverableStatus;
      token_status: TokenStatus;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Deliverable = Database['public']['Tables']['deliverables']['Row'];
export type Payment = Database['public']['Tables']['payments']['Row'];
export type ProcessedWebhookEvent = Database['public']['Tables']['processed_webhook_events']['Row'];
export type DownloadToken = Database['public']['Tables']['download_tokens']['Row'];
export type EmailOutbox = Database['public']['Tables']['email_outbox']['Row'];
