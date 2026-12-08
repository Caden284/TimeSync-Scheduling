// Generated from the live Supabase schema (Supabase MCP generate_typescript_types).
// Regenerate after each migration; do not edit by hand.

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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      availability_overrides: {
        Row: {
          alt_end_time: string | null
          alt_start_time: string | null
          created_at: string
          date: string
          employee_id: string
          employee_name: string
          id: string
          is_available: boolean
          org_id: string
          reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_end_time?: string | null
          alt_start_time?: string | null
          created_at?: string
          date: string
          employee_id: string
          employee_name: string
          id?: string
          is_available: boolean
          org_id: string
          reason?: string | null
          updated_at?: string
        }
        Update: {
          alt_end_time?: string | null
          alt_start_time?: string | null
          created_at?: string
          date?: string
          employee_id?: string
          employee_name?: string
          id?: string
          is_available?: boolean
          org_id?: string
          reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_overrides_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_overrides_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          color: string | null
          created_at: string
          id: string
          name: string
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          name: string
          org_id: string
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          name?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_season_hours: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          org_id: string
          regular_hours: NonNullable<Json>
          season_id: string
          updated_at: string
          weekly_availability: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          org_id: string
          regular_hours?: NonNullable<Json>
          season_id: string
          updated_at?: string
          weekly_availability?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          org_id?: string
          regular_hours?: NonNullable<Json>
          season_id?: string
          updated_at?: string
          weekly_availability?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "employee_season_hours_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_season_hours_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_season_hours_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          avatar_color: string | null
          calendar_token: string
          created_at: string
          department_id: string | null
          department_name: string | null
          email: string | null
          employment_type: string | null
          first_name: string
          id: string
          is_active: boolean
          last_name: string
          org_id: string
          pay_rate: number | null
          phone: string | null
          regular_hours: NonNullable<Json>
          role: string | null
          updated_at: string
          weekly_availability: NonNullable<Json>
          worker_type_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_color?: string | null
          calendar_token?: string
          created_at?: string
          department_id?: string | null
          department_name?: string | null
          email?: string | null
          employment_type?: string | null
          first_name: string
          id?: string
          is_active?: boolean
          last_name: string
          org_id: string
          pay_rate?: number | null
          phone?: string | null
          regular_hours?: NonNullable<Json>
          role?: string | null
          updated_at?: string
          weekly_availability?: NonNullable<Json>
          worker_type_id?: string | null
        }
        Update: {
          avatar_color?: string | null
          calendar_token?: string
          created_at?: string
          department_id?: string | null
          department_name?: string | null
          email?: string | null
          employment_type?: string | null
          first_name?: string
          id?: string
          is_active?: boolean
          last_name?: string
          org_id?: string
          pay_rate?: number | null
          phone?: string | null
          regular_hours?: NonNullable<Json>
          role?: string | null
          updated_at?: string
          weekly_availability?: NonNullable<Json>
          worker_type_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_worker_type_id_fkey"
            columns: ["worker_type_id"]
            isOneToOne: false
            referencedRelation: "worker_types"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          id: string
          name: string
          org_id: string
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          name: string
          org_id: string
          state?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          name?: string
          org_id?: string
          state?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "locations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          link: string | null
          org_id: string
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          org_id: string
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          link?: string | null
          org_id?: string
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          logo_initials: string | null
          name: string
          onboarding_completed_at: string | null
          primary_color: string | null
          theme: string
          timezone: string | null
          updated_at: string
          vertical: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          logo_initials?: string | null
          name: string
          onboarding_completed_at?: string | null
          primary_color?: string | null
          theme?: string
          timezone?: string | null
          updated_at?: string
          vertical?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          logo_initials?: string | null
          name?: string
          onboarding_completed_at?: string | null
          primary_color?: string | null
          theme?: string
          timezone?: string | null
          updated_at?: string
          vertical?: string | null
        }
        Relationships: []
      }
      schedules: {
        Row: {
          created_at: string
          id: string
          name: string | null
          org_id: string
          published_at: string | null
          status: string
          updated_at: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name?: string | null
          org_id: string
          published_at?: string | null
          status?: string
          updated_at?: string
          week_end: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string | null
          org_id?: string
          published_at?: string | null
          status?: string
          updated_at?: string
          week_end?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedules_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduling_rules: {
        Row: {
          constraint_type: string
          created_at: string
          description: string
          id: string
          is_enabled: boolean
          is_system: boolean
          name: string
          org_id: string
          parameters: NonNullable<Json>
          priority: number
          rule_type: string
          scope_depts: string[]
          scope_locations: string[]
          scope_roles: string[]
          scope_worker_types: string[]
          updated_at: string
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          constraint_type: string
          created_at?: string
          description?: string
          id?: string
          is_enabled?: boolean
          is_system?: boolean
          name: string
          org_id: string
          parameters?: NonNullable<Json>
          priority?: number
          rule_type: string
          scope_depts?: string[]
          scope_locations?: string[]
          scope_roles?: string[]
          scope_worker_types?: string[]
          updated_at?: string
          weight?: number | null
        }
        Update: {
          constraint_type?: string
          created_at?: string
          description?: string
          id?: string
          is_enabled?: boolean
          is_system?: boolean
          name?: string
          org_id?: string
          parameters?: NonNullable<Json>
          priority?: number
          rule_type?: string
          scope_depts?: string[]
          scope_locations?: string[]
          scope_roles?: string[]
          scope_worker_types?: string[]
          updated_at?: string
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "scheduling_rules_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          created_at: string
          end_date: string
          hours: NonNullable<Json>
          id: string
          is_active: boolean
          name: string
          org_id: string
          season_type: string
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          hours?: NonNullable<Json>
          id?: string
          is_active?: boolean
          name: string
          org_id: string
          season_type: string
          start_date: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_date?: string
          hours?: NonNullable<Json>
          id?: string
          is_active?: boolean
          name?: string
          org_id?: string
          season_type?: string
          start_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "seasons_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          employee_id: string
          employee_name: string
          id: string
          kind: string
          note: string | null
          org_id: string
          shift_id: string
          status: string
          swap_employee_id: string | null
          swap_shift_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          employee_id: string
          employee_name: string
          id?: string
          kind?: string
          note?: string | null
          org_id: string
          shift_id: string
          status?: string
          swap_employee_id?: string | null
          swap_shift_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          employee_id?: string
          employee_name?: string
          id?: string
          kind?: string
          note?: string | null
          org_id?: string
          shift_id?: string
          status?: string
          swap_employee_id?: string | null
          swap_shift_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_requests_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_requests_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_requests_swap_employee_id_fkey"
            columns: ["swap_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_requests_swap_shift_id_fkey"
            columns: ["swap_shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_templates: {
        Row: {
          color: string
          created_at: string
          days_of_week: number[]
          department_id: string | null
          department_name: string | null
          end_time: string
          id: string
          is_active: boolean
          min_staff: number
          name: string
          notes: string | null
          org_id: string
          preferred_employee_ids: string[]
          season_id: string
          start_time: string
          task_type_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          days_of_week?: number[]
          department_id?: string | null
          department_name?: string | null
          end_time: string
          id?: string
          is_active?: boolean
          min_staff?: number
          name: string
          notes?: string | null
          org_id: string
          preferred_employee_ids?: string[]
          season_id: string
          start_time: string
          task_type_id?: string | null
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          days_of_week?: number[]
          department_id?: string | null
          department_name?: string | null
          end_time?: string
          id?: string
          is_active?: boolean
          min_staff?: number
          name?: string
          notes?: string | null
          org_id?: string
          preferred_employee_ids?: string[]
          season_id?: string
          start_time?: string
          task_type_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_templates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_templates_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_templates_task_type_id_fkey"
            columns: ["task_type_id"]
            isOneToOne: false
            referencedRelation: "task_types"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          assigned_employee_ids: string[]
          assigned_employee_names: string[]
          color: string | null
          created_at: string
          date: string
          department_color: string | null
          department_id: string | null
          department_name: string | null
          end_time: string
          id: string
          is_event: boolean
          is_open: boolean
          location_id: string | null
          location_name: string | null
          max_staff: number | null
          min_staff: number
          notes: string | null
          org_id: string
          preferred_employee_ids: string[]
          schedule_id: string | null
          series_id: string | null
          shift_type: string
          start_time: string
          status: string
          task_type_id: string | null
          template_id: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_employee_ids?: string[]
          assigned_employee_names?: string[]
          color?: string | null
          created_at?: string
          date: string
          department_color?: string | null
          department_id?: string | null
          department_name?: string | null
          end_time: string
          id?: string
          is_event?: boolean
          is_open?: boolean
          location_id?: string | null
          location_name?: string | null
          max_staff?: number | null
          min_staff?: number
          notes?: string | null
          org_id: string
          preferred_employee_ids?: string[]
          schedule_id?: string | null
          series_id?: string | null
          shift_type?: string
          start_time: string
          status?: string
          task_type_id?: string | null
          template_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          assigned_employee_ids?: string[]
          assigned_employee_names?: string[]
          color?: string | null
          created_at?: string
          date?: string
          department_color?: string | null
          department_id?: string | null
          department_name?: string | null
          end_time?: string
          id?: string
          is_event?: boolean
          is_open?: boolean
          location_id?: string | null
          location_name?: string | null
          max_staff?: number | null
          min_staff?: number
          notes?: string | null
          org_id?: string
          preferred_employee_ids?: string[]
          schedule_id?: string | null
          series_id?: string | null
          shift_type?: string
          start_time?: string
          status?: string
          task_type_id?: string | null
          template_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_task_type_id_fkey"
            columns: ["task_type_id"]
            isOneToOne: false
            referencedRelation: "task_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "shift_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      task_types: {
        Row: {
          allowed_employee_ids: string[]
          allowed_worker_type_ids: string[]
          can_overlap: boolean
          color: string
          created_at: string
          description: string | null
          id: string
          is_break: boolean
          name: string
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_employee_ids?: string[]
          allowed_worker_type_ids?: string[]
          can_overlap?: boolean
          color?: string
          created_at?: string
          description?: string | null
          id?: string
          is_break?: boolean
          name: string
          org_id: string
          updated_at?: string
        }
        Update: {
          allowed_employee_ids?: string[]
          allowed_worker_type_ids?: string[]
          can_overlap?: boolean
          color?: string
          created_at?: string
          description?: string | null
          id?: string
          is_break?: boolean
          name?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_types_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      time_off_requests: {
        Row: {
          created_at: string
          employee_id: string | null
          employee_name: string
          end_date: string
          end_time: string | null
          id: string
          leave_type: string
          org_id: string
          reason: string | null
          start_date: string
          start_time: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id?: string | null
          employee_name: string
          end_date: string
          end_time?: string | null
          id?: string
          leave_type: string
          org_id: string
          reason?: string | null
          start_date: string
          start_time?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          employee_id?: string | null
          employee_name?: string
          end_date?: string
          end_time?: string | null
          id?: string
          leave_type?: string
          org_id?: string
          reason?: string | null
          start_date?: string
          start_time?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_off_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_off_requests_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          created_at: string
          email: string
          employee_id: string | null
          first_name: string
          id: string
          last_name: string
          org_id: string
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          employee_id?: string | null
          first_name?: string
          id?: string
          last_name?: string
          org_id: string
          role: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          employee_id?: string | null
          first_name?: string
          id?: string
          last_name?: string
          org_id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_profiles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      worker_types: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          org_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          org_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          org_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "worker_types_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bootstrap_organization: {
        Args: {
          p_first_name?: string
          p_last_name?: string
          p_org_name: string
          p_timezone?: string
          p_vertical?: string
        }
        Returns: string
      }
      rotate_my_calendar_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      set_my_availability: {
        Args: { p_availability: Json }
        Returns: undefined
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
