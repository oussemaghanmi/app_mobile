export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      admins: {
        Row: { created_at: string; granted_by: string | null; user_id: string };
        Insert: { created_at?: string; granted_by?: string | null; user_id: string };
        Update: { created_at?: string; granted_by?: string | null; user_id?: string };
        Relationships: [];
      };
      appointments: {
        Row: {
          created_at: string;
          duration_minutes: number;
          id: string;
          location: string | null;
          notes: string | null;
          patient_id: string;
          professional_id: string;
          starts_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          duration_minutes?: number;
          id?: string;
          location?: string | null;
          notes?: string | null;
          patient_id: string;
          professional_id?: string;
          starts_at: string;
        };
        Update: {
          created_at?: string;
          duration_minutes?: number;
          id?: string;
          location?: string | null;
          notes?: string | null;
          patient_id?: string;
          professional_id?: string;
          starts_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'appointments_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appointments_professional_id_fkey';
            columns: ['professional_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      care_assignments: {
        Row: {
          created_at: string;
          patient_id: string;
          professional_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          patient_id: string;
          professional_id: string;
        };
        Update: {
          created_at?: string;
          patient_id?: string;
          professional_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'care_assignments_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_assignments_professional_id_fkey';
            columns: ['professional_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      care_circle: {
        Row: {
          created_at: string;
          id: string;
          member_id: string;
          patient_id: string;
          receives_alerts: boolean;
          revoked_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          member_id: string;
          patient_id: string;
          receives_alerts?: boolean;
          revoked_at?: string | null;
          status?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          member_id?: string;
          patient_id?: string;
          receives_alerts?: boolean;
          revoked_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'care_circle_member_id_fkey';
            columns: ['member_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'care_circle_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      chatbot_usage: {
        Row: {
          day: string;
          messages: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          messages?: number;
          user_id: string;
        };
        Update: {
          day?: string;
          messages?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'chatbot_usage_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      checkin_settings: {
        Row: {
          check_time: string | null;
          enabled: boolean;
          patient_id: string;
          quiet_end: string | null;
          quiet_start: string | null;
          response_minutes: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          check_time?: string | null;
          enabled?: boolean;
          patient_id?: string;
          quiet_end?: string | null;
          quiet_start?: string | null;
          response_minutes?: number;
          updated_at?: string;
        };
        Update: {
          check_time?: string | null;
          enabled?: boolean;
          patient_id?: string;
          quiet_end?: string | null;
          quiet_start?: string | null;
          response_minutes?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'checkin_settings_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      circle_invitations: {
        Row: {
          code_hash: string;
          created_at: string;
          expires_at: string;
          id: string;
          patient_id: string;
          receives_alerts: boolean;
          used_at: string | null;
          used_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          patient_id?: string;
          receives_alerts?: boolean;
          used_at?: string | null;
          used_by?: string | null;
        };
        Update: {
          code_hash?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          patient_id?: string;
          receives_alerts?: boolean;
          used_at?: string | null;
          used_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'circle_invitations_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'circle_invitations_used_by_fkey';
            columns: ['used_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      community_comments: {
        Row: {
          author_id: string;
          content: string;
          created_at: string;
          hidden: boolean;
          id: string;
          post_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string;
          content: string;
          created_at?: string;
          hidden?: boolean;
          id?: string;
          post_id: string;
        };
        Update: {
          author_id?: string;
          content?: string;
          created_at?: string;
          hidden?: boolean;
          id?: string;
          post_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'community_comments_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'community_profiles';
            referencedColumns: ['user_id'];
          },
          {
            foreignKeyName: 'community_comments_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'community_posts';
            referencedColumns: ['id'];
          },
        ];
      };
      community_posts: {
        Row: {
          author_id: string;
          content: string;
          created_at: string;
          hidden: boolean;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string;
          content: string;
          created_at?: string;
          hidden?: boolean;
          id?: string;
        };
        Update: {
          author_id?: string;
          content?: string;
          created_at?: string;
          hidden?: boolean;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'community_posts_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'community_profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      community_profiles: {
        Row: {
          created_at: string;
          pseudonym: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          pseudonym: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          pseudonym?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'community_profiles_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      device_enrollments: {
        Row: {
          connection: string;
          created_at: string;
          created_by: string | null;
          device_id: string | null;
          display_name: string;
          expires_at: string;
          id: string;
          patient_id: string;
          token_hash: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          connection?: string;
          created_at?: string;
          created_by?: string | null;
          device_id?: string | null;
          display_name: string;
          expires_at?: string;
          id?: string;
          patient_id: string;
          token_hash: string;
          used_at?: string | null;
        };
        Update: {
          connection?: string;
          created_at?: string;
          created_by?: string | null;
          device_id?: string | null;
          display_name?: string;
          expires_at?: string;
          id?: string;
          patient_id?: string;
          token_hash?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'device_enrollments_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'device_enrollments_device_id_fkey';
            columns: ['device_id'];
            isOneToOne: false;
            referencedRelation: 'health_devices';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'device_enrollments_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      device_tokens: {
        Row: {
          created_at: string;
          platform: string;
          token: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          platform: string;
          token: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          platform?: string;
          token?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'device_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      drug_document_passages: {
        Row: {
          body: string;
          document_id: string;
          id: string;
          section: string;
          seq: number;
        };
        Insert: {
          body: string;
          document_id: string;
          id?: string;
          section: string;
          seq: number;
        };
        Update: {
          body?: string;
          document_id?: string;
          id?: string;
          section?: string;
          seq?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'drug_document_passages_document_id_fkey';
            columns: ['document_id'];
            isOneToOne: false;
            referencedRelation: 'drug_documents';
            referencedColumns: ['id'];
          },
        ];
      };
      drug_documents: {
        Row: {
          created_at: string;
          document_date: string;
          id: string;
          language: string;
          medication_key: string;
          source: string;
          source_url: string | null;
          status: string;
          title: string;
          validated_at: string | null;
          validated_by: string | null;
          version: number;
        };
        Insert: {
          created_at?: string;
          document_date: string;
          id?: string;
          language?: string;
          medication_key: string;
          source: string;
          source_url?: string | null;
          status?: string;
          title: string;
          validated_at?: string | null;
          validated_by?: string | null;
          version: number;
        };
        Update: {
          created_at?: string;
          document_date?: string;
          id?: string;
          language?: string;
          medication_key?: string;
          source?: string;
          source_url?: string | null;
          status?: string;
          title?: string;
          validated_at?: string | null;
          validated_by?: string | null;
          version?: number;
        };
        Relationships: [];
      };
      drug_glossary: {
        Row: {
          active_ingredient: string | null;
          arabic_kind: string | null;
          arabic_name: string | null;
          created_at: string;
          created_by: string | null;
          french_name: string | null;
          id: string;
          latin_name: string;
          name_key: string;
          replaced_by: string | null;
          source: string;
          source_url: string | null;
          status: string;
          usage_count: number;
          validated_at: string | null;
          validated_by: string | null;
        };
        Insert: {
          active_ingredient?: string | null;
          arabic_kind?: string | null;
          arabic_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          french_name?: string | null;
          id?: string;
          latin_name: string;
          name_key: string;
          replaced_by?: string | null;
          source: string;
          source_url?: string | null;
          status?: string;
          usage_count?: number;
          validated_at?: string | null;
          validated_by?: string | null;
        };
        Update: {
          active_ingredient?: string | null;
          arabic_kind?: string | null;
          arabic_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          french_name?: string | null;
          id?: string;
          latin_name?: string;
          name_key?: string;
          replaced_by?: string | null;
          source?: string;
          source_url?: string | null;
          status?: string;
          usage_count?: number;
          validated_at?: string | null;
          validated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'drug_glossary_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'drug_glossary_replaced_by_fkey';
            columns: ['replaced_by'];
            isOneToOne: false;
            referencedRelation: 'drug_glossary';
            referencedColumns: ['id'];
          },
        ];
      };
      feature_consents: {
        Row: {
          changed_at: string;
          enabled: boolean;
          feature: string;
          patient_id: string;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          enabled?: boolean;
          feature: string;
          patient_id?: string;
        };
        Update: {
          changed_at?: string;
          enabled?: boolean;
          feature?: string;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'feature_consents_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      health_devices: {
        Row: {
          connection: string;
          created_at: string;
          display_name: string;
          id: string;
          last_sync_at: string | null;
          patient_id: string;
        };
        ComputedFields: never;
        Insert: {
          connection: string;
          created_at?: string;
          display_name: string;
          id?: string;
          last_sync_at?: string | null;
          patient_id?: string;
        };
        Update: {
          connection?: string;
          created_at?: string;
          display_name?: string;
          id?: string;
          last_sync_at?: string | null;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'health_devices_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      health_measurements: {
        Row: {
          created_at: string;
          device_id: string | null;
          id: string;
          kind: string;
          measured_at: string;
          patient_id: string;
          source: string;
          source_ref: string | null;
          unit: string;
          value_1: number;
          value_2: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          device_id?: string | null;
          id?: string;
          kind: string;
          measured_at: string;
          patient_id?: string;
          source?: string;
          source_ref?: string | null;
          unit: string;
          value_1: number;
          value_2?: number | null;
        };
        Update: {
          created_at?: string;
          device_id?: string | null;
          id?: string;
          kind?: string;
          measured_at?: string;
          patient_id?: string;
          source?: string;
          source_ref?: string | null;
          unit?: string;
          value_1?: number;
          value_2?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'health_measurements_device_id_fkey';
            columns: ['device_id'];
            isOneToOne: false;
            referencedRelation: 'health_devices';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'health_measurements_kind_fkey';
            columns: ['kind'];
            isOneToOne: false;
            referencedRelation: 'measurement_types';
            referencedColumns: ['code'];
          },
          {
            foreignKeyName: 'health_measurements_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      invitations: {
        Row: {
          code_hash: string;
          created_at: string;
          created_by: string;
          expires_at: string;
          id: string;
          kind: string;
          share_patients: boolean;
          used_at: string | null;
          used_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          created_at?: string;
          created_by: string;
          expires_at?: string;
          id?: string;
          kind: string;
          share_patients?: boolean;
          used_at?: string | null;
          used_by?: string | null;
        };
        Update: {
          code_hash?: string;
          created_at?: string;
          created_by?: string;
          expires_at?: string;
          id?: string;
          kind?: string;
          share_patients?: boolean;
          used_at?: string | null;
          used_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'invitations_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invitations_used_by_fkey';
            columns: ['used_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      live_locations: {
        Row: {
          accuracy_m: number | null;
          event_id: string;
          id: string;
          lat: number;
          lng: number;
          patient_id: string;
          recorded_at: string;
        };
        ComputedFields: never;
        Insert: {
          accuracy_m?: number | null;
          event_id: string;
          id?: string;
          lat: number;
          lng: number;
          patient_id?: string;
          recorded_at?: string;
        };
        Update: {
          accuracy_m?: number | null;
          event_id?: string;
          id?: string;
          lat?: number;
          lng?: number;
          patient_id?: string;
          recorded_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_locations_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'safety_events';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'live_locations_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      measurement_types: {
        Row: {
          code: string;
          created_at: string;
          label: string | null;
          loinc_code: string | null;
          patient_id: string | null;
          units: string[];
          value_count: number;
        };
        ComputedFields: never;
        Insert: {
          code?: string;
          created_at?: string;
          label?: string | null;
          loinc_code?: string | null;
          patient_id?: string | null;
          units: string[];
          value_count: number;
        };
        Update: {
          code?: string;
          created_at?: string;
          label?: string | null;
          loinc_code?: string | null;
          patient_id?: string | null;
          units?: string[];
          value_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'measurement_types_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      medication_aliases: {
        Row: {
          alias_key: string;
          medication_key: string;
          validated_at: string;
          validated_by: string;
        };
        Insert: {
          alias_key: string;
          medication_key: string;
          validated_at?: string;
          validated_by: string;
        };
        Update: {
          alias_key?: string;
          medication_key?: string;
          validated_at?: string;
          validated_by?: string;
        };
        Relationships: [];
      };
      medication_intakes: {
        Row: {
          id: string;
          patient_id: string;
          prescription_id: string;
          scheduled_at: string;
          status: Database['public']['Enums']['intake_status'];
          taken_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          patient_id: string;
          prescription_id: string;
          scheduled_at: string;
          status?: Database['public']['Enums']['intake_status'];
          taken_at?: string | null;
        };
        Update: {
          id?: string;
          patient_id?: string;
          prescription_id?: string;
          scheduled_at?: string;
          status?: Database['public']['Enums']['intake_status'];
          taken_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'medication_intakes_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'medication_intakes_prescription_id_fkey';
            columns: ['prescription_id'];
            isOneToOne: false;
            referencedRelation: 'prescriptions';
            referencedColumns: ['id'];
          },
        ];
      };
      monitoring_keys: {
        Row: {
          created_at: string;
          key_hash: string;
          last_used_at: string | null;
          patient_id: string;
        };
        Insert: {
          created_at?: string;
          key_hash: string;
          last_used_at?: string | null;
          patient_id: string;
        };
        Update: {
          created_at?: string;
          key_hash?: string;
          last_used_at?: string | null;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'monitoring_keys_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      mood_logs: {
        Row: {
          day: string;
          mood: number;
          patient_id: string;
        };
        ComputedFields: never;
        Insert: {
          day?: string;
          mood: number;
          patient_id: string;
        };
        Update: {
          day?: string;
          mood?: number;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'mood_logs_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      n1_experiments: {
        Row: {
          created_at: string;
          habit: string;
          id: string;
          outcome: string;
          patient_id: string;
          period_days: number;
          schedule: string[];
          start_date: string;
          status: string;
          washout_days: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          habit: string;
          id?: string;
          outcome: string;
          patient_id?: string;
          period_days?: number;
          schedule: string[];
          start_date: string;
          status?: string;
          washout_days?: number;
        };
        Update: {
          created_at?: string;
          habit?: string;
          id?: string;
          outcome?: string;
          patient_id?: string;
          period_days?: number;
          schedule?: string[];
          start_date?: string;
          status?: string;
          washout_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'n1_experiments_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      nursing_notes: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          nurse_id: string;
          patient_id: string;
        };
        ComputedFields: never;
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          nurse_id: string;
          patient_id: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          nurse_id?: string;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'nursing_notes_nurse_id_fkey';
            columns: ['nurse_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'nursing_notes_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      pending_checkins: {
        Row: {
          answered_at: string | null;
          due_at: string;
          event_id: string | null;
          id: string;
          patient_id: string;
          sent_at: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          due_at: string;
          event_id?: string | null;
          id?: string;
          patient_id: string;
          sent_at?: string;
          status?: string;
        };
        Update: {
          answered_at?: string | null;
          due_at?: string;
          event_id?: string | null;
          id?: string;
          patient_id?: string;
          sent_at?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'pending_checkins_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'safety_events';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'pending_checkins_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      prescription_versions: {
        Row: {
          active: boolean;
          changed_by: string | null;
          dosage: string;
          end_date: string | null;
          glossary_id: string | null;
          id: string;
          medication: string;
          missed_dose_note: string | null;
          patient_id: string;
          prescription_id: string;
          replaced_at: string;
          start_date: string;
          times_of_day: string[];
          valid_from: string;
          version: number;
        };
        Insert: {
          active: boolean;
          changed_by?: string | null;
          dosage: string;
          end_date?: string | null;
          glossary_id?: string | null;
          id?: string;
          medication: string;
          missed_dose_note?: string | null;
          patient_id: string;
          prescription_id: string;
          replaced_at?: string;
          start_date: string;
          times_of_day: string[];
          valid_from: string;
          version: number;
        };
        Update: {
          active?: boolean;
          changed_by?: string | null;
          dosage?: string;
          end_date?: string | null;
          glossary_id?: string | null;
          id?: string;
          medication?: string;
          missed_dose_note?: string | null;
          patient_id?: string;
          prescription_id?: string;
          replaced_at?: string;
          start_date?: string;
          times_of_day?: string[];
          valid_from?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'prescription_versions_changed_by_fkey';
            columns: ['changed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prescription_versions_glossary_id_fkey';
            columns: ['glossary_id'];
            isOneToOne: false;
            referencedRelation: 'drug_glossary';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prescription_versions_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prescription_versions_prescription_id_fkey';
            columns: ['prescription_id'];
            isOneToOne: false;
            referencedRelation: 'prescriptions';
            referencedColumns: ['id'];
          },
        ];
      };
      prescriptions: {
        Row: {
          active: boolean;
          created_at: string;
          dosage: string;
          end_date: string | null;
          glossary_id: string | null;
          id: string;
          medication: string;
          missed_dose_note: string | null;
          patient_id: string;
          prescribed_by: string;
          start_date: string;
          times_of_day: string[];
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          dosage: string;
          end_date?: string | null;
          glossary_id?: string | null;
          id?: string;
          medication: string;
          missed_dose_note?: string | null;
          patient_id: string;
          prescribed_by: string;
          start_date?: string;
          times_of_day: string[];
        };
        Update: {
          active?: boolean;
          created_at?: string;
          dosage?: string;
          end_date?: string | null;
          glossary_id?: string | null;
          id?: string;
          medication?: string;
          missed_dose_note?: string | null;
          patient_id?: string;
          prescribed_by?: string;
          start_date?: string;
          times_of_day?: string[];
        };
        Relationships: [
          {
            foreignKeyName: 'prescriptions_glossary_id_fkey';
            columns: ['glossary_id'];
            isOneToOne: false;
            referencedRelation: 'drug_glossary';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prescriptions_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'prescriptions_prescribed_by_fkey';
            columns: ['prescribed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      private_journal: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          patient_id: string;
        };
        ComputedFields: never;
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          patient_id: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          patient_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'private_journal_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          first_name: string;
          id: string;
          language: string;
          last_name: string;
          notif_community: boolean;
          notif_meds: boolean;
          notif_tips: boolean;
          role: Database['public']['Enums']['app_role'];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          first_name?: string;
          id: string;
          language?: string;
          last_name?: string;
          notif_community?: boolean;
          notif_meds?: boolean;
          notif_tips?: boolean;
          role?: Database['public']['Enums']['app_role'];
        };
        Update: {
          created_at?: string;
          first_name?: string;
          id?: string;
          language?: string;
          last_name?: string;
          notif_community?: boolean;
          notif_meds?: boolean;
          notif_tips?: boolean;
          role?: Database['public']['Enums']['app_role'];
        };
        Relationships: [];
      };
      recipes: {
        Row: {
          created_at: string;
          emoji: string;
          id: string;
          image_url: string | null;
          ingredients_ar: string;
          ingredients_en: string;
          ingredients_fr: string;
          ingredients_tn: string;
          phase: Database['public']['Enums']['recipe_phase'];
          prep_minutes: number | null;
          slug: string;
          steps_ar: string;
          steps_en: string;
          steps_fr: string;
          steps_tn: string;
          summary_ar: string;
          summary_en: string;
          summary_fr: string;
          summary_tn: string;
          title_ar: string;
          title_en: string;
          title_fr: string;
          title_tn: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          emoji?: string;
          id?: string;
          image_url?: string | null;
          ingredients_ar: string;
          ingredients_en: string;
          ingredients_fr: string;
          ingredients_tn: string;
          phase?: Database['public']['Enums']['recipe_phase'];
          prep_minutes?: number | null;
          slug: string;
          steps_ar: string;
          steps_en: string;
          steps_fr: string;
          steps_tn: string;
          summary_ar: string;
          summary_en: string;
          summary_fr: string;
          summary_tn: string;
          title_ar: string;
          title_en: string;
          title_fr: string;
          title_tn: string;
        };
        Update: {
          created_at?: string;
          emoji?: string;
          id?: string;
          image_url?: string | null;
          ingredients_ar?: string;
          ingredients_en?: string;
          ingredients_fr?: string;
          ingredients_tn?: string;
          phase?: Database['public']['Enums']['recipe_phase'];
          prep_minutes?: number | null;
          slug?: string;
          steps_ar?: string;
          steps_en?: string;
          steps_fr?: string;
          steps_tn?: string;
          summary_ar?: string;
          summary_en?: string;
          summary_fr?: string;
          summary_tn?: string;
          title_ar?: string;
          title_en?: string;
          title_fr?: string;
          title_tn?: string;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          comment_id: string | null;
          created_at: string;
          details: string | null;
          id: string;
          post_id: string | null;
          reason: string;
          reporter_id: string;
        };
        ComputedFields: never;
        Insert: {
          comment_id?: string | null;
          created_at?: string;
          details?: string | null;
          id?: string;
          post_id?: string | null;
          reason: string;
          reporter_id?: string;
        };
        Update: {
          comment_id?: string | null;
          created_at?: string;
          details?: string | null;
          id?: string;
          post_id?: string | null;
          reason?: string;
          reporter_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reports_comment_id_fkey';
            columns: ['comment_id'];
            isOneToOne: false;
            referencedRelation: 'community_comments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'community_posts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      safe_zones: {
        Row: {
          accepted_at: string | null;
          center_lat: number;
          center_lng: number;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          patient_id: string;
          radius_m: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          center_lat: number;
          center_lng: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          patient_id: string;
          radius_m: number;
          status?: string;
        };
        Update: {
          accepted_at?: string | null;
          center_lat?: number;
          center_lng?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          patient_id?: string;
          radius_m?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'safe_zones_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'safe_zones_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      safety_event_acks: {
        Row: {
          acked_at: string;
          event_id: string;
          member_id: string;
        };
        ComputedFields: never;
        Insert: {
          acked_at?: string;
          event_id: string;
          member_id?: string;
        };
        Update: {
          acked_at?: string;
          event_id?: string;
          member_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'safety_event_acks_event_id_fkey';
            columns: ['event_id'];
            isOneToOne: false;
            referencedRelation: 'safety_events';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'safety_event_acks_member_id_fkey';
            columns: ['member_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      safety_events: {
        Row: {
          alert_recipients: number | null;
          alert_sent_at: string | null;
          closed_at: string | null;
          created_at: string;
          id: string;
          kind: string;
          patient_id: string;
          status: string;
          zone_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          alert_recipients?: number | null;
          alert_sent_at?: string | null;
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          patient_id?: string;
          status?: string;
          zone_id?: string | null;
        };
        Update: {
          alert_recipients?: number | null;
          alert_sent_at?: string | null;
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          patient_id?: string;
          status?: string;
          zone_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'safety_events_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'safety_events_zone_id_fkey';
            columns: ['zone_id'];
            isOneToOne: false;
            referencedRelation: 'safe_zones';
            referencedColumns: ['id'];
          },
        ];
      };
      safety_settings: {
        Row: {
          alert_caregivers: boolean;
          location_sharing_changed_at: string | null;
          location_sharing_enabled: boolean;
          patient_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          alert_caregivers?: boolean;
          location_sharing_changed_at?: string | null;
          location_sharing_enabled?: boolean;
          patient_id?: string;
          updated_at?: string;
        };
        Update: {
          alert_caregivers?: boolean;
          location_sharing_changed_at?: string | null;
          location_sharing_enabled?: boolean;
          patient_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'safety_settings_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      stores: {
        Row: {
          address: string | null;
          city: string;
          created_at: string;
          id: string;
          kind: string;
          lat: number;
          lon: number;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          city: string;
          created_at?: string;
          id?: string;
          kind?: string;
          lat: number;
          lon: number;
          name: string;
        };
        Update: {
          address?: string | null;
          city?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          lat?: number;
          lon?: number;
          name?: string;
        };
        Relationships: [];
      };
      symptom_logs: {
        Row: {
          id: string;
          logged_at: string;
          notes: string | null;
          on_period: boolean;
          pain_level: number | null;
          patient_id: string;
          stools_per_day: number | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          logged_at?: string;
          notes?: string | null;
          on_period?: boolean;
          pain_level?: number | null;
          patient_id: string;
          stools_per_day?: number | null;
        };
        Update: {
          id?: string;
          logged_at?: string;
          notes?: string | null;
          on_period?: boolean;
          pain_level?: number | null;
          patient_id?: string;
          stools_per_day?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'symptom_logs_patient_id_fkey';
            columns: ['patient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      tips: {
        Row: {
          ar: string | null;
          category: string;
          en: string | null;
          fr: string;
          id: number;
          tn: string | null;
        };
        ComputedFields: never;
        Insert: {
          ar?: string | null;
          category: string;
          en?: string | null;
          fr: string;
          id?: number;
          tn?: string | null;
        };
        Update: {
          ar?: string | null;
          category?: string;
          en?: string | null;
          fr?: string;
          id?: number;
          tn?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_circle_invitation: { Args: { p_code: string }; Returns: string };
      admin_assign: { Args: { p_patient: string; p_professional: string }; Returns: undefined };
      admin_list_reports: {
        Args: Record<PropertyKey, never>;
        Returns: {
          author_pseudonym: string;
          content: string;
          content_id: string;
          hidden: boolean;
          kind: string;
          last_reported_at: string;
          reason: string;
          report_count: number;
        }[];
      };
      admin_remove_content: { Args: { p_id: string; p_kind: string }; Returns: undefined };
      admin_restore_content: { Args: { p_id: string; p_kind: string }; Returns: undefined };
      admin_set_role: {
        Args: { p_role: Database['public']['Enums']['app_role']; p_user: string };
        Returns: undefined;
      };
      admin_unassign: { Args: { p_patient: string; p_professional: string }; Returns: undefined };
      alert_targets: {
        Args: { p_event: string };
        Returns: {
          kind: string;
          patient_first_name: string;
          platform: string;
          recipient_language: string;
          token: string;
        }[];
      };
      answer_checkin: { Args: { p_checkin: string; p_ok: boolean }; Returns: string };
      can_receive_alerts: { Args: { p_patient: string }; Returns: boolean };
      circle_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          circle_id: string;
          created_at: string;
          i_am_patient: boolean;
          other_first_name: string;
          other_id: string;
          other_last_name: string;
          receives_alerts: boolean;
          status: string;
        }[];
      };
      claim_alert_dispatch: { Args: { p_event: string }; Returns: string };
      consume_chatbot_quota: { Args: { p_limit?: number }; Returns: number };
      create_circle_invitation: { Args: { p_receives_alerts?: boolean }; Returns: string };
      create_device_enrollment: {
        Args: { p_connection?: string; p_display_name: string; p_patient: string };
        Returns: string;
      };
      create_monitoring_key: { Args: Record<PropertyKey, never>; Returns: string };
      create_invitation: { Args: { p_kind: string; p_share_patients?: boolean }; Returns: string };
      create_n1_experiment: {
        Args: {
          p_blocks?: number;
          p_habit: string;
          p_outcome: string;
          p_period_days?: number;
          p_start?: string;
        };
        Returns: Database['public']['Tables']['n1_experiments']['Row'];
      };
      current_checkin: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['Tables']['pending_checkins']['Row'][];
      };
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      document_for: {
        Args: { p_at?: string; p_language?: string; p_medication: string };
        Returns: {
          document_date: string;
          document_id: string;
          is_exact: boolean;
          medication_key: string;
          source: string;
          source_url: string | null;
          status: string;
          title: string;
          version: number;
        }[];
      };
      drug_name_key: { Args: { p_name: string }; Returns: string };
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json };
      forget_device_tokens: { Args: { p_tokens: string[] }; Returns: number };
      generate_intakes: { Args: { p_days?: number }; Returns: number };
      in_my_care_team: { Args: { p_profile: string }; Returns: boolean };
      in_my_circle: { Args: { p_patient: string }; Returns: boolean };
      ingest_drug_document: {
        Args: {
          p_document_date: string;
          p_language: string;
          p_medication: string;
          p_passages: Json;
          p_source: string;
          p_source_url: string;
          p_title: string;
          p_validated_by: string;
        };
        Returns: string;
      };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_assigned_to: { Args: { p_patient: string }; Returns: boolean };
      manage_change_role: {
        Args: { p_role: Database['public']['Enums']['app_role']; p_user: string };
        Returns: undefined;
      };
      manage_list_users: {
        Args: { p_search?: string };
        Returns: {
          created_at: string;
          email: string;
          first_name: string;
          id: string;
          is_admin: boolean;
          last_name: string;
          role: Database['public']['Enums']['app_role'];
        }[];
      };
      manage_set_admin: { Args: { p_admin: boolean; p_user: string }; Returns: undefined };
      medication_key: { Args: { p_name: string }; Returns: string };
      monthly_adherence: { Args: { p_month?: string }; Returns: number };
      my_habit_changes: {
        Args: { p_threshold?: number; p_today?: string };
        Returns: {
          direction: string;
          is_signal: boolean;
          recent_days: number;
          recent_median: number;
          reference_days: number;
          reference_median: number;
          score: number;
          variable: string;
        }[];
      };
      my_role: { Args: Record<PropertyKey, never>; Returns: Database['public']['Enums']['app_role'] };
      n1_experiment_result: {
        Args: { p_experiment: string; p_today?: string };
        Returns: {
          autocorrelation: number;
          mean_with: number;
          mean_without: number;
          n_with: number;
          n_without: number;
          prob_better: number;
          verdict: string;
        }[];
      };
      n1_normal_cdf: { Args: { x: number }; Returns: number };
      open_scheduled_checkins: { Args: Record<PropertyKey, never>; Returns: number };
      open_scheduled_checkins_at: { Args: { p_now: string }; Returns: number };
      process_missed_checkins: {
        Args: Record<PropertyKey, never>;
        Returns: { checkin_id: string; event_id: string; patient_id: string }[];
      };
      propose_medication: { Args: { p_name: string }; Returns: string };
      purge_stale_drug_candidates: { Args: { p_age?: unknown }; Returns: number };
      record_alert_dispatch: { Args: { p_event: string; p_recipients: number }; Returns: undefined };
      redeem_device_enrollment: { Args: { p_token: string }; Returns: string };
      redeem_invitation: { Args: { p_code: string }; Returns: string };
      register_device_token: { Args: { p_platform: string; p_token: string }; Returns: undefined };
      search_passages: {
        Args: { p_document: string; p_limit?: number; p_query: string };
        Returns: { body: string; passage_id: string; rank: number; section: string; seq: number }[];
      };
      start_checkin: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['Tables']['pending_checkins']['Row'];
      };
      suggest_medications: {
        Args: { p_max?: number; p_prefix: string };
        Returns: {
          active_ingredient: string;
          french_name: string;
          global_usage: number;
          id: string;
          latin_name: string;
          my_usage: number;
          validated: boolean;
        }[];
      };
      zone_transition: {
        Args: { p_key: string; p_kind: string; p_zone: string };
        Returns: { event_id: string; is_new: boolean }[];
      };
    };
    Enums: {
      app_role: 'patient' | 'doctor' | 'nurse';
      intake_status: 'pending' | 'taken' | 'skipped';
      recipe_phase: 'flare' | 'remission' | 'all';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema['Tables'] & DefaultSchema['Views']) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ['patient', 'doctor', 'nurse'],
      intake_status: ['pending', 'taken', 'skipped'],
      recipe_phase: ['flare', 'remission', 'all'],
    },
  },
} as const;
