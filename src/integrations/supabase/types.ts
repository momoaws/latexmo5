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
      invite_emails: {
        Row: {
          email: string
          id: number
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: never
          sent_at?: string
          user_id: string
        }
        Update: {
          email?: string
          id?: never
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          id: string
          project_tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id: string
          project_tags?: string[]
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id?: string
          project_tags?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      project_comments: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          file: string
          id: string
          line: number
          parent_id: string | null
          project_id: string
          quote: string
          resolved_at: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          author_name?: string
          body: string
          created_at?: string
          file?: string
          id?: string
          line?: number
          parent_id?: string | null
          project_id: string
          quote?: string
          resolved_at?: string | null
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          file?: string
          id?: string
          line?: number
          parent_id?: string | null
          project_id?: string
          quote?: string
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "project_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_comments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_docs: {
        Row: {
          project_id: string
          seq: number
          state: string
          state_seq: number
        }
        ComputedFields: never
        Insert: {
          project_id: string
          seq?: number
          state: string
          state_seq?: number
        }
        Update: {
          project_id?: string
          seq?: number
          state?: string
          state_seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_docs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_changes: {
        Row: {
          author_id: string
          author_name: string
          changes: Json
          created_at: string
          id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          author_name?: string
          changes: Json
          created_at?: string
          id?: string
          project_id: string
        }
        Update: {
          author_id?: string
          author_name?: string
          changes?: Json
          created_at?: string
          id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_changes_project_id_fkey"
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
          role: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          project_id: string
          role: string
          token?: string
        }
        Update: {
          created_at?: string
          id?: string
          project_id?: string
          role?: string
          token?: string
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
      project_shelf: {
        Row: {
          place: string | null
          project_id: string
          tags: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          place?: string | null
          project_id: string
          tags?: string[]
          user_id?: string
        }
        Update: {
          place?: string | null
          project_id?: string
          tags?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_shelf_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_shares: {
        Row: {
          created_at: string
          email: string
          id: string
          invited_by: string
          link_id: string | null
          project_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          invited_by?: string
          link_id?: string | null
          project_id: string
          role?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          link_id?: string | null
          project_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_shares_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_messages: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          edited_at: string | null
          id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          author_name?: string
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          project_id: string
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_messages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_suggestions: {
        Row: {
          anchor: NonNullable<Json>
          author_id: string
          author_name: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          file: string
          id: string
          original: string
          project_id: string
          replacement: string
          status: string
        }
        ComputedFields: never
        Insert: {
          anchor: NonNullable<Json>
          author_id?: string
          author_name?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          file: string
          id?: string
          original?: string
          project_id: string
          replacement?: string
          status?: string
        }
        Update: {
          anchor?: NonNullable<Json>
          author_id?: string
          author_name?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          file?: string
          id?: string
          original?: string
          project_id?: string
          replacement?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_suggestions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_updates: {
        Row: {
          author_id: string
          created_at: string
          data: string
          project_id: string
          seq: number
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          data: string
          project_id: string
          seq: number
        }
        Update: {
          author_id?: string
          created_at?: string
          data?: string
          project_id?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_updates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "project_docs"
            referencedColumns: ["project_id"]
          },
        ]
      }
      project_versions: {
        Row: {
          author_name: string
          created_at: string
          created_by: string
          files: NonNullable<Json>
          id: string
          label: string
          project_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string
          created_at?: string
          created_by?: string
          files: NonNullable<Json>
          id?: string
          label?: string
          project_id: string
          title?: string
        }
        Update: {
          author_name?: string
          created_at?: string
          created_by?: string
          files?: NonNullable<Json>
          id?: string
          label?: string
          project_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_versions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          active_file: string
          files: NonNullable<Json>
          id: string
          messages: NonNullable<Json>
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active_file?: string
          files: NonNullable<Json>
          id?: string
          messages?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          active_file?: string
          files?: NonNullable<Json>
          id?: string
          messages?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      announce_presence: {
        Args: { p_project: string; p_state: Json }
        Returns: undefined
      }
      commentable_project_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      compact_project_doc: {
        Args: { p_project: string; p_state: string; p_upto: number }
        Returns: undefined
      }
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined }
      editable_project_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      move_file_comments: {
        Args: { p_from: string; p_project: string; p_to: string }
        Returns: undefined
      }
      move_file_suggestions: {
        Args: { p_anchors: Json; p_from: string; p_project: string; p_to: string }
        Returns: undefined
      }
      open_project_link: { Args: { p_join: boolean; p_token: string }; Returns: Json }
      owned_project_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      project_people: {
        Args: { p_project: string }
        Returns: { id: string; name: string; role: string }[]
      }
      project_role: { Args: { p_project: string }; Returns: string }
      pull_project_doc: {
        Args: { p_after: number; p_project: string }
        Returns: Json
      }
      push_project_update: {
        Args: { p_data: string; p_project: string }
        Returns: number
      }
      revoke_project_link: { Args: { p_link: string; p_remove: boolean }; Returns: undefined }
      second_factor_done: { Args: Record<PropertyKey, never>; Returns: boolean }
      seed_project_doc: {
        Args: { p_project: string; p_state: string }
        Returns: undefined
      }
      shared_project_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      transfer_project: { Args: { p_project: string; p_share: string }; Returns: undefined }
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
