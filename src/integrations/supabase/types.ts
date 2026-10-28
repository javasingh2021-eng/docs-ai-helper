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
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      answer_feedback: {
        Row: {
          answer: string | null
          created_at: string
          id: string
          message_id: string
          question: string | null
          rating: number
          thread_id: string | null
        }
        Insert: {
          answer?: string | null
          created_at?: string
          id?: string
          message_id: string
          question?: string | null
          rating: number
          thread_id?: string | null
        }
        Update: {
          answer?: string | null
          created_at?: string
          id?: string
          message_id?: string
          question?: string | null
          rating?: number
          thread_id?: string | null
        }
        Relationships: []
      }
      document_chunks: {
        Row: {
          chunk_index: number
          content: string
          document_id: string
          embedding: string
          id: string
          ingested_at: string
          namespace: string
          page_number: number | null
          paragraph_number: number | null
          section_title: string | null
          source: string
          total_chunks: number
        }
        Insert: {
          chunk_index: number
          content: string
          document_id: string
          embedding: string
          id?: string
          ingested_at?: string
          namespace?: string
          page_number?: number | null
          paragraph_number?: number | null
          section_title?: string | null
          source: string
          total_chunks: number
        }
        Update: {
          chunk_index?: number
          content?: string
          document_id?: string
          embedding?: string
          id?: string
          ingested_at?: string
          namespace?: string
          page_number?: number | null
          paragraph_number?: number | null
          section_title?: string | null
          source?: string
          total_chunks?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          byte_size: number
          category: string | null
          char_count: number
          chunk_count: number
          content_hash: string | null
          embedding_model: string
          error_message: string | null
          file_type: string
          id: string
          ingested_at: string
          key_takeaways: Json | null
          key_terms: Json | null
          namespace: string
          rich_summary: string | null
          section_summaries: Json | null
          source: string
          status: string
          summary: string | null
          tags: string[]
        }
        Insert: {
          byte_size?: number
          category?: string | null
          char_count?: number
          chunk_count?: number
          content_hash?: string | null
          embedding_model?: string
          error_message?: string | null
          file_type: string
          id?: string
          ingested_at?: string
          key_takeaways?: Json | null
          key_terms?: Json | null
          namespace?: string
          rich_summary?: string | null
          section_summaries?: Json | null
          source: string
          status?: string
          summary?: string | null
          tags?: string[]
        }
        Update: {
          byte_size?: number
          category?: string | null
          char_count?: number
          chunk_count?: number
          content_hash?: string | null
          embedding_model?: string
          error_message?: string | null
          file_type?: string
          id?: string
          ingested_at?: string
          key_takeaways?: Json | null
          key_terms?: Json | null
          namespace?: string
          rich_summary?: string | null
          section_summaries?: Json | null
          source?: string
          status?: string
          summary?: string | null
          tags?: string[]
        }
        Relationships: []
      }
      query_log: {
        Row: {
          answered: boolean
          confidence: string | null
          created_at: string
          id: string
          mode: string
          question: string
          rewritten_query: string | null
          source_count: number
          top_similarity: number | null
        }
        Insert: {
          answered?: boolean
          confidence?: string | null
          created_at?: string
          id?: string
          mode?: string
          question: string
          rewritten_query?: string | null
          source_count?: number
          top_similarity?: number | null
        }
        Update: {
          answered?: boolean
          confidence?: string | null
          created_at?: string
          id?: string
          mode?: string
          question?: string
          rewritten_query?: string | null
          source_count?: number
          top_similarity?: number | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      match_document_chunks: {
        Args: {
          filter_namespace?: string
          match_count?: number
          query_embedding: string
        }
        Returns: {
          chunk_index: number
          content: string
          document_id: string
          id: string
          page_number: number
          paragraph_number: number
          section_title: string
          similarity: number
          source: string
          total_chunks: number
        }[]
      }
      match_document_chunks_filtered: {
        Args: {
          filter_namespace?: string
          filter_tags?: string[]
          match_count?: number
          query_embedding: string
        }
        Returns: {
          chunk_index: number
          content: string
          document_id: string
          id: string
          page_number: number
          paragraph_number: number
          section_title: string
          similarity: number
          source: string
          total_chunks: number
        }[]
      }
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
