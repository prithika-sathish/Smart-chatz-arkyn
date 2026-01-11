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
      chat_document_chunks: {
        Row: {
          chat_document_id: string
          chat_id: string
          chunk_index: number
          content: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          chat_document_id: string
          chat_id: string
          chunk_index: number
          content: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          chat_document_id?: string
          chat_id?: string
          chunk_index?: number
          content?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_document_chunks_chat_document_id_fkey"
            columns: ["chat_document_id"]
            isOneToOne: false
            referencedRelation: "chat_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_document_chunks_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_documents: {
        Row: {
          chat_id: string
          content_hash: string | null
          created_at: string
          error_message: string | null
          file_path: string
          file_size: number | null
          file_type: string
          id: string
          name: string
          processing_stage: string | null
          status: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          chat_id: string
          content_hash?: string | null
          created_at?: string
          error_message?: string | null
          file_path: string
          file_size?: number | null
          file_type: string
          id?: string
          name: string
          processing_stage?: string | null
          status?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          chat_id?: string
          content_hash?: string | null
          created_at?: string
          error_message?: string | null
          file_path?: string
          file_size?: number | null
          file_type?: string
          id?: string
          name?: string
          processing_stage?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_documents_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
        ]
      }
      chats: {
        Row: {
          created_at: string
          default_model: string | null
          folder_id: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          default_model?: string | null
          folder_id: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          default_model?: string | null
          folder_id?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chats_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
        ]
      }
      document_chunks: {
        Row: {
          chunk_index: number
          content: string
          created_at: string
          document_id: string
          embedding: string | null
          folder_id: string
          id: string
          user_id: string
        }
        Insert: {
          chunk_index: number
          content: string
          created_at?: string
          document_id: string
          embedding?: string | null
          folder_id: string
          id?: string
          user_id: string
        }
        Update: {
          chunk_index?: number
          content?: string
          created_at?: string
          document_id?: string
          embedding?: string | null
          folder_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_chunks_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
        ]
      }
      document_jobs: {
        Row: {
          attempts: number | null
          chat_document_id: string | null
          created_at: string | null
          document_id: string | null
          id: string
          last_error: string | null
          max_attempts: number | null
          next_run_at: string | null
          processing_completed_at: string | null
          processing_started_at: string | null
          scope: string
          status: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          attempts?: number | null
          chat_document_id?: string | null
          created_at?: string | null
          document_id?: string | null
          id?: string
          last_error?: string | null
          max_attempts?: number | null
          next_run_at?: string | null
          processing_completed_at?: string | null
          processing_started_at?: string | null
          scope: string
          status?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          attempts?: number | null
          chat_document_id?: string | null
          created_at?: string | null
          document_id?: string | null
          id?: string
          last_error?: string | null
          max_attempts?: number | null
          next_run_at?: string | null
          processing_completed_at?: string | null
          processing_started_at?: string | null
          scope?: string
          status?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_jobs_chat_document_id_fkey"
            columns: ["chat_document_id"]
            isOneToOne: false
            referencedRelation: "chat_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_jobs_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          content_hash: string | null
          created_at: string
          error_message: string | null
          file_path: string
          file_size: number | null
          file_type: string
          folder_id: string
          id: string
          name: string
          processing_stage: string | null
          status: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          content_hash?: string | null
          created_at?: string
          error_message?: string | null
          file_path: string
          file_size?: number | null
          file_type: string
          folder_id: string
          id?: string
          name: string
          processing_stage?: string | null
          status?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          content_hash?: string | null
          created_at?: string
          error_message?: string | null
          file_path?: string
          file_size?: number | null
          file_type?: string
          folder_id?: string
          id?: string
          name?: string
          processing_stage?: string | null
          status?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
        ]
      }
      folders: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          chat_id: string
          content: string
          created_at: string
          id: string
          metadata: Json | null
          model: string | null
          parent_message_id: string | null
          role: string
          tokens_used: number | null
          user_id: string
        }
        Insert: {
          chat_id: string
          content: string
          created_at?: string
          id?: string
          metadata?: Json | null
          model?: string | null
          parent_message_id?: string | null
          role: string
          tokens_used?: number | null
          user_id: string
        }
        Update: {
          chat_id?: string
          content?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          model?: string | null
          parent_message_id?: string | null
          role?: string
          tokens_used?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      processing_logs: {
        Row: {
          chunk_count: number | null
          created_at: string | null
          document_id: string | null
          duration_ms: number | null
          error_message: string | null
          event_type: string
          extraction_method: string | null
          id: string
          job_id: string | null
          metadata: Json | null
          model: string | null
          provider: string | null
          tokens_used: number | null
          user_id: string
        }
        Insert: {
          chunk_count?: number | null
          created_at?: string | null
          document_id?: string | null
          duration_ms?: number | null
          error_message?: string | null
          event_type: string
          extraction_method?: string | null
          id?: string
          job_id?: string | null
          metadata?: Json | null
          model?: string | null
          provider?: string | null
          tokens_used?: number | null
          user_id: string
        }
        Update: {
          chunk_count?: number | null
          created_at?: string | null
          document_id?: string | null
          duration_ms?: number | null
          error_message?: string | null
          event_type?: string
          extraction_method?: string | null
          id?: string
          job_id?: string | null
          metadata?: Json | null
          model?: string | null
          provider?: string | null
          tokens_used?: number | null
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          default_model: string | null
          email: string | null
          full_name: string | null
          id: string
          theme: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          default_model?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          theme?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          default_model?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          theme?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_usage: {
        Row: {
          created_at: string | null
          doc_processing_limit: number | null
          doc_processing_today: number | null
          doc_uploads_limit: number | null
          doc_uploads_today: number | null
          id: string
          last_reset_date: string | null
          max_upload_size_mb: number | null
          messages_limit: number | null
          messages_today: number | null
          multi_model_limit: number | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          doc_processing_limit?: number | null
          doc_processing_today?: number | null
          doc_uploads_limit?: number | null
          doc_uploads_today?: number | null
          id?: string
          last_reset_date?: string | null
          max_upload_size_mb?: number | null
          messages_limit?: number | null
          messages_today?: number | null
          multi_model_limit?: number | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          doc_processing_limit?: number | null
          doc_processing_today?: number | null
          doc_uploads_limit?: number | null
          doc_uploads_today?: number | null
          id?: string
          last_reset_date?: string | null
          max_upload_size_mb?: number | null
          messages_limit?: number | null
          messages_today?: number | null
          multi_model_limit?: number | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_next_document_job: {
        Args: never
        Returns: {
          job_attempts: number
          job_chat_document_id: string
          job_document_id: string
          job_id: string
          job_scope: string
          job_user_id: string
        }[]
      }
      get_user_usage: {
        Args: { p_user_id: string }
        Returns: {
          created_at: string | null
          doc_processing_limit: number | null
          doc_processing_today: number | null
          doc_uploads_limit: number | null
          doc_uploads_today: number | null
          id: string
          last_reset_date: string | null
          max_upload_size_mb: number | null
          messages_limit: number | null
          messages_today: number | null
          multi_model_limit: number | null
          updated_at: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_usage"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      hybrid_search:
        | {
            Args: {
              match_count?: number
              match_folder_id: string
              query_embedding: string
              query_text: string
            }
            Returns: {
              content: string
              document_id: string
              id: string
              keyword_rank: number
              similarity: number
            }[]
          }
        | {
            Args: {
              match_count?: number
              match_folder_id: string
              query_embedding: string
              query_text: string
            }
            Returns: {
              content: string
              document_id: string
              id: string
              keyword_rank: number
              similarity: number
            }[]
          }
      increment_doc_processing: {
        Args: { p_user_id: string }
        Returns: {
          created_at: string | null
          doc_processing_limit: number | null
          doc_processing_today: number | null
          doc_uploads_limit: number | null
          doc_uploads_today: number | null
          id: string
          last_reset_date: string | null
          max_upload_size_mb: number | null
          messages_limit: number | null
          messages_today: number | null
          multi_model_limit: number | null
          updated_at: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_usage"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      increment_messages: {
        Args: { p_user_id: string }
        Returns: {
          created_at: string | null
          doc_processing_limit: number | null
          doc_processing_today: number | null
          doc_uploads_limit: number | null
          doc_uploads_today: number | null
          id: string
          last_reset_date: string | null
          max_upload_size_mb: number | null
          messages_limit: number | null
          messages_today: number | null
          multi_model_limit: number | null
          updated_at: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_usage"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      is_admin: { Args: { p_user_id: string }; Returns: boolean }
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
