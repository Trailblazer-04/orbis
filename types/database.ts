export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      businesses: {
        Row: {
          id: string;
          name: string;
          business_type: Database["public"]["Enums"]["business_type"];
          industry_key: string;
          description: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          business_type?: Database["public"]["Enums"]["business_type"];
          industry_key?: string;
          description?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          business_type?: Database["public"]["Enums"]["business_type"];
          industry_key?: string;
          description?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "businesses_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "businesses_industry_key_fkey";
            columns: ["industry_key"];
            isOneToOne: false;
            referencedRelation: "industry_templates";
            referencedColumns: ["industry_key"];
          },
        ];
      };
      module_catalog: {
        Row: {
          module_key: string;
          is_core: boolean;
          required_module_keys: string[];
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          module_key: string;
          is_core?: boolean;
          required_module_keys?: string[];
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          module_key?: string;
          is_core?: boolean;
          required_module_keys?: string[];
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      industry_templates: {
        Row: {
          industry_key: string;
          name: string;
          description: string;
          legacy_business_type: Database["public"]["Enums"]["business_type"];
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          industry_key: string;
          name: string;
          description: string;
          legacy_business_type: Database["public"]["Enums"]["business_type"];
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          industry_key?: string;
          name?: string;
          description?: string;
          legacy_business_type?: Database["public"]["Enums"]["business_type"];
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      industry_template_modules: {
        Row: {
          industry_key: string;
          module_key: string;
          is_available: boolean;
          enabled_by_default: boolean;
        };
        Insert: {
          industry_key: string;
          module_key: string;
          is_available?: boolean;
          enabled_by_default?: boolean;
        };
        Update: {
          industry_key?: string;
          module_key?: string;
          is_available?: boolean;
          enabled_by_default?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "industry_template_modules_industry_key_fkey";
            columns: ["industry_key"];
            isOneToOne: false;
            referencedRelation: "industry_templates";
            referencedColumns: ["industry_key"];
          },
          {
            foreignKeyName: "industry_template_modules_module_key_fkey";
            columns: ["module_key"];
            isOneToOne: false;
            referencedRelation: "module_catalog";
            referencedColumns: ["module_key"];
          },
        ];
      };
      bill_of_materials: {
        Row: {
          id: string;
          business_id: string;
          product_id: string;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          product_id: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          product_id?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bom_items: {
        Row: {
          id: string;
          business_id: string;
          bom_id: string;
          material_id: string;
          quantity_per_unit: number;
          unit_label: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          bom_id: string;
          material_id: string;
          quantity_per_unit: number;
          unit_label?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          bom_id?: string;
          material_id?: string;
          quantity_per_unit?: number;
          unit_label?: string;
        };
        Relationships: [];
      };
      production_orders: {
        Row: {
          id: string;
          business_id: string;
          order_number: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          quantity_to_produce: number;
          quantity_produced: number;
          deadline: string;
          assigned_to: string | null;
          machine_id: string | null;
          worker_id: string | null;
          scheduled_date: string | null;
          status: Database["public"]["Enums"]["production_status"];
          qc_status: "not_applicable" | "pending_inspection" | "passed" | "rework_required" | "rejected";
          materials_consumed: boolean;
          notes: string | null;
          started_at: string | null;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          order_number?: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          quantity_to_produce: number;
          quantity_produced?: number;
          deadline: string;
          assigned_to?: string | null;
          machine_id?: string | null;
          worker_id?: string | null;
          scheduled_date?: string | null;
          status?: Database["public"]["Enums"]["production_status"];
          qc_status?: "not_applicable" | "pending_inspection" | "passed" | "rework_required" | "rejected";
          materials_consumed?: boolean;
          notes?: string | null;
          started_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          order_number?: string;
          product_id?: string;
          product_name?: string;
          product_sku?: string;
          quantity_to_produce?: number;
          quantity_produced?: number;
          deadline?: string;
          assigned_to?: string | null;
          machine_id?: string | null;
          worker_id?: string | null;
          scheduled_date?: string | null;
          status?: Database["public"]["Enums"]["production_status"];
          qc_status?: "not_applicable" | "pending_inspection" | "passed" | "rework_required" | "rejected";
          materials_consumed?: boolean;
          notes?: string | null;
          started_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      quality_inspections: {
        Row: {
          id: string;
          business_id: string;
          production_order_id: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          inspected_quantity: number;
          accepted_quantity: number;
          rejected_quantity: number;
          decision: "passed" | "rework" | "rejected";
          defect_notes: string | null;
          stock_released: boolean;
          inspected_by: string | null;
          inspected_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          production_order_id: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          inspected_quantity: number;
          accepted_quantity: number;
          rejected_quantity: number;
          decision: "passed" | "rework" | "rejected";
          defect_notes?: string | null;
          stock_released?: boolean;
          inspected_by?: string | null;
          inspected_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          production_order_id?: string;
          product_id?: string;
          product_name?: string;
          product_sku?: string;
          inspected_quantity?: number;
          accepted_quantity?: number;
          rejected_quantity?: number;
          decision?: "passed" | "rework" | "rejected";
          defect_notes?: string | null;
          stock_released?: boolean;
          inspected_by?: string | null;
          inspected_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      suppliers: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          contact_name: string | null;
          email: string | null;
          phone: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          name?: string;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      purchase_orders: {
        Row: {
          id: string;
          business_id: string;
          po_number: string;
          supplier_id: string;
          supplier_name: string;
          status: Database["public"]["Enums"]["purchase_order_status"];
          expected_delivery: string | null;
          total_cost: number;
          notes: string | null;
          ordered_at: string | null;
          received_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          po_number?: string;
          supplier_id: string;
          supplier_name: string;
          status?: Database["public"]["Enums"]["purchase_order_status"];
          expected_delivery?: string | null;
          total_cost?: number;
          notes?: string | null;
          ordered_at?: string | null;
          received_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          po_number?: string;
          supplier_id?: string;
          supplier_name?: string;
          status?: Database["public"]["Enums"]["purchase_order_status"];
          expected_delivery?: string | null;
          total_cost?: number;
          notes?: string | null;
          ordered_at?: string | null;
          received_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      purchase_order_items: {
        Row: {
          id: string;
          business_id: string;
          purchase_order_id: string;
          material_id: string;
          material_name: string;
          material_sku: string;
          quantity: number;
          unit_cost: number;
          line_total: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          purchase_order_id: string;
          material_id: string;
          material_name: string;
          material_sku: string;
          quantity: number;
          unit_cost: number;
          line_total?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          purchase_order_id?: string;
          material_id?: string;
          material_name?: string;
          material_sku?: string;
          quantity?: number;
          unit_cost?: number;
          line_total?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      payment_gateway_configs: {
        Row: {
          id: string;
          business_id: string;
          provider: Database["public"]["Enums"]["payment_gateway_provider"];
          is_enabled: boolean;
          currency: string;
          sandbox_mode: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          provider?: Database["public"]["Enums"]["payment_gateway_provider"];
          is_enabled?: boolean;
          currency?: string;
          sandbox_mode?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          provider?: Database["public"]["Enums"]["payment_gateway_provider"];
          is_enabled?: boolean;
          currency?: string;
          sandbox_mode?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_transactions: {
        Row: {
          id: string;
          business_id: string;
          transaction_number: string;
          order_id: string;
          customer_id: string | null;
          provider: Database["public"]["Enums"]["payment_gateway_provider"];
          provider_reference: string | null;
          idempotency_key: string;
          amount: number;
          refunded_amount: number;
          currency: string;
          status: Database["public"]["Enums"]["payment_transaction_status"];
          failure_reason: string | null;
          metadata: Json;
          paid_at: string | null;
          failed_at: string | null;
          refunded_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          transaction_number?: string;
          order_id: string;
          customer_id?: string | null;
          provider?: Database["public"]["Enums"]["payment_gateway_provider"];
          provider_reference?: string | null;
          idempotency_key: string;
          amount: number;
          refunded_amount?: number;
          currency?: string;
          status?: Database["public"]["Enums"]["payment_transaction_status"];
          failure_reason?: string | null;
          metadata?: Json;
          paid_at?: string | null;
          failed_at?: string | null;
          refunded_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          transaction_number?: string;
          order_id?: string;
          customer_id?: string | null;
          provider?: Database["public"]["Enums"]["payment_gateway_provider"];
          provider_reference?: string | null;
          idempotency_key?: string;
          amount?: number;
          refunded_amount?: number;
          currency?: string;
          status?: Database["public"]["Enums"]["payment_transaction_status"];
          failure_reason?: string | null;
          metadata?: Json;
          paid_at?: string | null;
          failed_at?: string | null;
          refunded_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_webhook_events: {
        Row: {
          id: string;
          business_id: string | null;
          provider: Database["public"]["Enums"]["payment_gateway_provider"];
          provider_event_id: string;
          event_type: string;
          payload: Json;
          processed_at: string;
        };
        Insert: {
          id?: string;
          business_id?: string | null;
          provider: Database["public"]["Enums"]["payment_gateway_provider"];
          provider_event_id: string;
          event_type: string;
          payload?: Json;
          processed_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string | null;
          provider?: Database["public"]["Enums"]["payment_gateway_provider"];
          provider_event_id?: string;
          event_type?: string;
          payload?: Json;
          processed_at?: string;
        };
        Relationships: [];
      };
      storefront_settings: {
        Row: {
          id: string;
          business_id: string;
          store_slug: string;
          store_name: string;
          tagline: string | null;
          is_published: boolean;
          support_email: string | null;
          free_shipping_threshold: number | null;
          shipping_options: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          store_slug: string;
          store_name: string;
          tagline?: string | null;
          is_published?: boolean;
          support_email?: string | null;
          free_shipping_threshold?: number | null;
          shipping_options?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          store_slug?: string;
          store_name?: string;
          tagline?: string | null;
          is_published?: boolean;
          support_email?: string | null;
          free_shipping_threshold?: number | null;
          shipping_options?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      storefront_listings: {
        Row: {
          id: string;
          business_id: string;
          product_id: string;
          is_listed: boolean;
          is_featured: boolean;
          image_url: string | null;
          store_description: string | null;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          product_id: string;
          is_listed?: boolean;
          is_featured?: boolean;
          image_url?: string | null;
          store_description?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          product_id?: string;
          is_listed?: boolean;
          is_featured?: boolean;
          image_url?: string | null;
          store_description?: string | null;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_shipments: {
        Row: {
          id: string;
          business_id: string;
          order_id: string;
          carrier: string;
          tracking_number: string | null;
          shipping_method: string;
          shipping_address: string;
          shipping_cost: number;
          status: Database["public"]["Enums"]["fulfillment_status"];
          notes: string | null;
          shipped_at: string | null;
          delivered_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          order_id: string;
          carrier: string;
          tracking_number?: string | null;
          shipping_method?: string;
          shipping_address: string;
          shipping_cost?: number;
          status?: Database["public"]["Enums"]["fulfillment_status"];
          notes?: string | null;
          shipped_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          order_id?: string;
          carrier?: string;
          tracking_number?: string | null;
          shipping_method?: string;
          shipping_address?: string;
          shipping_cost?: number;
          status?: Database["public"]["Enums"]["fulfillment_status"];
          notes?: string | null;
          shipped_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_returns: {
        Row: {
          id: string;
          business_id: string;
          return_number: string;
          order_id: string;
          customer_id: string | null;
          reason: string;
          status: Database["public"]["Enums"]["return_status"];
          refund_amount: number;
          restock_inventory: boolean;
          stock_restocked: boolean;
          notes: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          return_number?: string;
          order_id: string;
          customer_id?: string | null;
          reason: string;
          status?: Database["public"]["Enums"]["return_status"];
          refund_amount?: number;
          restock_inventory?: boolean;
          stock_restocked?: boolean;
          notes?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          return_number?: string;
          order_id?: string;
          customer_id?: string | null;
          reason?: string;
          status?: Database["public"]["Enums"]["return_status"];
          refund_amount?: number;
          restock_inventory?: boolean;
          stock_restocked?: boolean;
          notes?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_return_items: {
        Row: {
          id: string;
          business_id: string;
          return_id: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          quantity: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          return_id: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          quantity: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          return_id?: string;
          product_id?: string;
          product_name?: string;
          product_sku?: string;
          quantity?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      restaurant_service_configs: {
        Row: {
          id: string;
          business_id: string;
          service_type: Database["public"]["Enums"]["restaurant_service_type"];
          is_enabled: boolean;
          default_prep_minutes: number;
          service_fee: number;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          service_type: Database["public"]["Enums"]["restaurant_service_type"];
          is_enabled?: boolean;
          default_prep_minutes?: number;
          service_fee?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          service_type?: Database["public"]["Enums"]["restaurant_service_type"];
          is_enabled?: boolean;
          default_prep_minutes?: number;
          service_fee?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      dining_tables: {
        Row: {
          id: string;
          business_id: string;
          table_number: string;
          section: string;
          capacity: number;
          status: Database["public"]["Enums"]["dining_table_status"];
          current_order_id: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          table_number: string;
          section?: string;
          capacity: number;
          status?: Database["public"]["Enums"]["dining_table_status"];
          current_order_id?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          table_number?: string;
          section?: string;
          capacity?: number;
          status?: Database["public"]["Enums"]["dining_table_status"];
          current_order_id?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      table_reservations: {
        Row: {
          id: string;
          business_id: string;
          table_id: string | null;
          customer_id: string | null;
          guest_name: string;
          guest_phone: string | null;
          party_size: number;
          reservation_date: string;
          start_time: string;
          duration_minutes: number;
          status: Database["public"]["Enums"]["reservation_status"];
          is_walk_in: boolean;
          order_id: string | null;
          notes: string | null;
          seated_at: string | null;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          table_id?: string | null;
          customer_id?: string | null;
          guest_name: string;
          guest_phone?: string | null;
          party_size: number;
          reservation_date: string;
          start_time: string;
          duration_minutes?: number;
          status?: Database["public"]["Enums"]["reservation_status"];
          is_walk_in?: boolean;
          order_id?: string | null;
          notes?: string | null;
          seated_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          table_id?: string | null;
          customer_id?: string | null;
          guest_name?: string;
          guest_phone?: string | null;
          party_size?: number;
          reservation_date?: string;
          start_time?: string;
          duration_minutes?: number;
          status?: Database["public"]["Enums"]["reservation_status"];
          is_walk_in?: boolean;
          order_id?: string | null;
          notes?: string | null;
          seated_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      kitchen_tickets: {
        Row: {
          id: string;
          business_id: string;
          order_id: string;
          status: Database["public"]["Enums"]["kitchen_ticket_status"];
          priority: Database["public"]["Enums"]["kitchen_ticket_priority"];
          station: string | null;
          table_or_channel: string | null;
          target_prep_minutes: number;
          assigned_cook: string | null;
          kitchen_notes: string | null;
          queued_at: string;
          prep_started_at: string | null;
          ready_at: string | null;
          served_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          order_id: string;
          status?: Database["public"]["Enums"]["kitchen_ticket_status"];
          priority?: Database["public"]["Enums"]["kitchen_ticket_priority"];
          station?: string | null;
          table_or_channel?: string | null;
          target_prep_minutes?: number;
          assigned_cook?: string | null;
          kitchen_notes?: string | null;
          queued_at?: string;
          prep_started_at?: string | null;
          ready_at?: string | null;
          served_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          order_id?: string;
          status?: Database["public"]["Enums"]["kitchen_ticket_status"];
          priority?: Database["public"]["Enums"]["kitchen_ticket_priority"];
          station?: string | null;
          table_or_channel?: string | null;
          target_prep_minutes?: number;
          assigned_cook?: string | null;
          kitchen_notes?: string | null;
          queued_at?: string;
          prep_started_at?: string | null;
          ready_at?: string | null;
          served_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      machines: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          code: string;
          work_center: string | null;
          status: Database["public"]["Enums"]["machine_status"];
          hourly_operating_cost: number;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          code: string;
          work_center?: string | null;
          status?: Database["public"]["Enums"]["machine_status"];
          hourly_operating_cost?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          name?: string;
          code?: string;
          work_center?: string | null;
          status?: Database["public"]["Enums"]["machine_status"];
          hourly_operating_cost?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      production_workers: {
        Row: {
          id: string;
          business_id: string;
          user_id: string | null;
          full_name: string;
          role_title: string;
          shift: string;
          hourly_rate: number;
          is_active: boolean;
          responsibilities: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          user_id?: string | null;
          full_name: string;
          role_title?: string;
          shift?: string;
          hourly_rate?: number;
          is_active?: boolean;
          responsibilities?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          user_id?: string | null;
          full_name?: string;
          role_title?: string;
          shift?: string;
          hourly_rate?: number;
          is_active?: boolean;
          responsibilities?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      production_cost_entries: {
        Row: {
          id: string;
          business_id: string;
          production_order_id: string;
          cost_type: Database["public"]["Enums"]["production_cost_type"];
          description: string;
          hours: number;
          rate: number;
          amount: number;
          worker_id: string | null;
          machine_id: string | null;
          incurred_at: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          production_order_id: string;
          cost_type: Database["public"]["Enums"]["production_cost_type"];
          description: string;
          hours?: number;
          rate?: number;
          amount: number;
          worker_id?: string | null;
          machine_id?: string | null;
          incurred_at?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          production_order_id?: string;
          cost_type?: Database["public"]["Enums"]["production_cost_type"];
          description?: string;
          hours?: number;
          rate?: number;
          amount?: number;
          worker_id?: string | null;
          machine_id?: string | null;
          incurred_at?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      production_order_materials: {
        Row: {
          id: string;
          business_id: string;
          production_order_id: string;
          material_id: string;
          material_name: string;
          material_sku: string;
          quantity_required: number;
          quantity_consumed: number;
        };
        Insert: {
          id?: string;
          business_id: string;
          production_order_id: string;
          material_id: string;
          material_name: string;
          material_sku: string;
          quantity_required: number;
          quantity_consumed?: number;
        };
        Update: {
          id?: string;
          business_id?: string;
          production_order_id?: string;
          material_id?: string;
          material_name?: string;
          material_sku?: string;
          quantity_required?: number;
          quantity_consumed?: number;
        };
        Relationships: [];
      };
      campaign_channel_metrics: {
        Row: {
          id: string;
          business_id: string;
          campaign_id: string;
          channel: string;
          metric_date: string;
          impressions: number;
          reach: number;
          engagement: number;
          clicks: number;
          conversions: number;
          spend: number;
          attributed_revenue: number;
          source: "manual" | "synced";
          notes: string | null;
          recorded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          campaign_id: string;
          channel: string;
          metric_date?: string;
          impressions?: number;
          reach?: number;
          engagement?: number;
          clicks?: number;
          conversions?: number;
          spend?: number;
          attributed_revenue?: number;
          source?: "manual" | "synced";
          notes?: string | null;
          recorded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          campaign_id?: string;
          channel?: string;
          metric_date?: string;
          impressions?: number;
          reach?: number;
          engagement?: number;
          clicks?: number;
          conversions?: number;
          spend?: number;
          attributed_revenue?: number;
          source?: "manual" | "synced";
          notes?: string | null;
          recorded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      content_posts: {
        Row: {
          id: string;
          business_id: string;
          customer_id: string;
          campaign_id: string | null;
          deliverable_id: string | null;
          task_id: string | null;
          title: string;
          caption: string | null;
          channel: string;
          publish_date: string;
          publish_time: string | null;
          assigned_to: string | null;
          status: Database["public"]["Enums"]["content_status"];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          customer_id: string;
          campaign_id?: string | null;
          deliverable_id?: string | null;
          task_id?: string | null;
          title: string;
          caption?: string | null;
          channel: string;
          publish_date: string;
          publish_time?: string | null;
          assigned_to?: string | null;
          status?: Database["public"]["Enums"]["content_status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          customer_id?: string;
          campaign_id?: string | null;
          deliverable_id?: string | null;
          task_id?: string | null;
          title?: string;
          caption?: string | null;
          channel?: string;
          publish_date?: string;
          publish_time?: string | null;
          assigned_to?: string | null;
          status?: Database["public"]["Enums"]["content_status"];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      deliverable_reviews: {
        Row: {
          id: string;
          business_id: string;
          deliverable_id: string;
          version_number: number;
          reviewer_name: string;
          reviewer_email: string | null;
          reviewer_role: "client" | "agency";
          decision: "comment" | "changes_requested" | "approved";
          comment: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          deliverable_id: string;
          version_number: number;
          reviewer_name: string;
          reviewer_email?: string | null;
          reviewer_role: "client" | "agency";
          decision: "comment" | "changes_requested" | "approved";
          comment?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          deliverable_id?: string;
          version_number?: number;
          reviewer_name?: string;
          reviewer_email?: string | null;
          reviewer_role?: "client" | "agency";
          decision?: "comment" | "changes_requested" | "approved";
          comment?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      deliverable_versions: {
        Row: {
          id: string;
          business_id: string;
          deliverable_id: string;
          version_number: number;
          notes: string | null;
          file_path: string | null;
          file_name: string | null;
          file_mime_type: string | null;
          file_size_bytes: number | null;
          external_url: string | null;
          submitted_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          deliverable_id: string;
          version_number: number;
          notes?: string | null;
          file_path?: string | null;
          file_name?: string | null;
          file_mime_type?: string | null;
          file_size_bytes?: number | null;
          external_url?: string | null;
          submitted_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          deliverable_id?: string;
          version_number?: number;
          notes?: string | null;
          file_path?: string | null;
          file_name?: string | null;
          file_mime_type?: string | null;
          file_size_bytes?: number | null;
          external_url?: string | null;
          submitted_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      deliverables: {
        Row: {
          id: string;
          business_id: string;
          customer_id: string;
          campaign_id: string | null;
          task_id: string | null;
          title: string;
          description: string | null;
          deliverable_type: Database["public"]["Enums"]["deliverable_type"];
          assigned_to: string | null;
          due_date: string | null;
          status: Database["public"]["Enums"]["deliverable_status"];
          current_version: number;
          review_token: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          customer_id: string;
          campaign_id?: string | null;
          task_id?: string | null;
          title: string;
          description?: string | null;
          deliverable_type?: Database["public"]["Enums"]["deliverable_type"];
          assigned_to?: string | null;
          due_date?: string | null;
          status?: Database["public"]["Enums"]["deliverable_status"];
          current_version?: number;
          review_token?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          customer_id?: string;
          campaign_id?: string | null;
          task_id?: string | null;
          title?: string;
          description?: string | null;
          deliverable_type?: Database["public"]["Enums"]["deliverable_type"];
          assigned_to?: string | null;
          due_date?: string | null;
          status?: Database["public"]["Enums"]["deliverable_status"];
          current_version?: number;
          review_token?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      campaign_tasks: {
        Row: {
          id: string;
          business_id: string;
          campaign_id: string;
          title: string;
          description: string | null;
          channel: string | null;
          assigned_to: string | null;
          priority: Database["public"]["Enums"]["task_priority"];
          status: Database["public"]["Enums"]["task_status"];
          due_date: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          campaign_id: string;
          title: string;
          description?: string | null;
          channel?: string | null;
          assigned_to?: string | null;
          priority?: Database["public"]["Enums"]["task_priority"];
          status?: Database["public"]["Enums"]["task_status"];
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          campaign_id?: string;
          title?: string;
          description?: string | null;
          channel?: string | null;
          assigned_to?: string | null;
          priority?: Database["public"]["Enums"]["task_priority"];
          status?: Database["public"]["Enums"]["task_status"];
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campaign_tasks_business_campaign_fkey";
            columns: ["business_id", "campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      campaigns: {
        Row: {
          id: string;
          business_id: string;
          campaign_number: string;
          customer_id: string;
          client_name: string;
          name: string;
          objective: string | null;
          channels: string[];
          budget: number;
          spent: number;
          lead_id: string | null;
          start_date: string;
          deadline: string;
          status: Database["public"]["Enums"]["campaign_status"];
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          campaign_number?: string;
          customer_id: string;
          client_name: string;
          name: string;
          objective?: string | null;
          channels?: string[];
          budget?: number;
          spent?: number;
          lead_id?: string | null;
          start_date: string;
          deadline: string;
          status?: Database["public"]["Enums"]["campaign_status"];
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          campaign_number?: string;
          customer_id?: string;
          client_name?: string;
          name?: string;
          objective?: string | null;
          channels?: string[];
          budget?: number;
          spent?: number;
          lead_id?: string | null;
          start_date?: string;
          deadline?: string;
          status?: Database["public"]["Enums"]["campaign_status"];
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "campaigns_business_customer_fkey";
            columns: ["business_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      engagement_invoices: {
        Row: {
          id: string;
          business_id: string;
          engagement_id: string;
          invoice_number: string;
          title: string;
          amount: number;
          amount_paid: number;
          status: Database["public"]["Enums"]["payment_status"];
          issue_date: string;
          due_date: string;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          engagement_id: string;
          invoice_number: string;
          title: string;
          amount: number;
          amount_paid?: number;
          status?: Database["public"]["Enums"]["payment_status"];
          issue_date?: string;
          due_date: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          engagement_id?: string;
          invoice_number?: string;
          title?: string;
          amount?: number;
          amount_paid?: number;
          status?: Database["public"]["Enums"]["payment_status"];
          issue_date?: string;
          due_date?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "engagement_invoices_business_engagement_fkey";
            columns: ["business_id", "engagement_id"];
            isOneToOne: false;
            referencedRelation: "engagements";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      task_comments: {
        Row: {
          id: string;
          business_id: string;
          task_id: string;
          author_id: string;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          task_id: string;
          author_id: string;
          body: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          task_id?: string;
          author_id?: string;
          body?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      time_entries: {
        Row: {
          id: string;
          business_id: string;
          engagement_id: string;
          task_id: string | null;
          user_id: string;
          description: string;
          started_at: string | null;
          ended_at: string | null;
          duration_minutes: number;
          entry_date: string;
          is_billable: boolean;
          hourly_rate: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          engagement_id: string;
          task_id?: string | null;
          user_id: string;
          description: string;
          started_at?: string | null;
          ended_at?: string | null;
          duration_minutes?: number;
          entry_date?: string;
          is_billable?: boolean;
          hourly_rate?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          engagement_id?: string;
          task_id?: string | null;
          user_id?: string;
          description?: string;
          started_at?: string | null;
          ended_at?: string | null;
          duration_minutes?: number;
          entry_date?: string;
          is_billable?: boolean;
          hourly_rate?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "time_entries_business_engagement_fkey";
            columns: ["business_id", "engagement_id"];
            isOneToOne: false;
            referencedRelation: "engagements";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      engagement_tasks: {
        Row: {
          id: string;
          business_id: string;
          engagement_id: string;
          title: string;
          description: string | null;
          assigned_to: string | null;
          priority: Database["public"]["Enums"]["task_priority"];
          status: Database["public"]["Enums"]["task_status"];
          due_date: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          engagement_id: string;
          title: string;
          description?: string | null;
          assigned_to?: string | null;
          priority?: Database["public"]["Enums"]["task_priority"];
          status?: Database["public"]["Enums"]["task_status"];
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          engagement_id?: string;
          title?: string;
          description?: string | null;
          assigned_to?: string | null;
          priority?: Database["public"]["Enums"]["task_priority"];
          status?: Database["public"]["Enums"]["task_status"];
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "engagement_tasks_business_engagement_fkey";
            columns: ["business_id", "engagement_id"];
            isOneToOne: false;
            referencedRelation: "engagements";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      engagements: {
        Row: {
          id: string;
          business_id: string;
          engagement_number: string;
          customer_id: string;
          client_name: string;
          title: string;
          objective: string | null;
          description: string | null;
          lead_id: string | null;
          start_date: string;
          deadline: string;
          status: Database["public"]["Enums"]["engagement_status"];
          fee_amount: number;
          hourly_rate: number;
          amount_paid: number;
          payment_status: Database["public"]["Enums"]["payment_status"];
          invoice_number: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          engagement_number?: string;
          customer_id: string;
          client_name: string;
          title: string;
          objective?: string | null;
          description?: string | null;
          lead_id?: string | null;
          start_date: string;
          deadline: string;
          status?: Database["public"]["Enums"]["engagement_status"];
          fee_amount?: number;
          amount_paid?: number;
          payment_status?: Database["public"]["Enums"]["payment_status"];
          invoice_number?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          engagement_number?: string;
          customer_id?: string;
          client_name?: string;
          title?: string;
          objective?: string | null;
          description?: string | null;
          lead_id?: string | null;
          start_date?: string;
          deadline?: string;
          status?: Database["public"]["Enums"]["engagement_status"];
          fee_amount?: number;
          amount_paid?: number;
          payment_status?: Database["public"]["Enums"]["payment_status"];
          invoice_number?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "engagements_business_customer_fkey";
            columns: ["business_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      appointments: {
        Row: {
          id: string;
          business_id: string;
          appointment_number: string;
          customer_id: string;
          customer_name: string;
          customer_email: string | null;
          customer_phone: string | null;
          service_id: string;
          service_name: string;
          duration_minutes: number;
          price: number;
          assigned_to: string | null;
          scheduled_date: string;
          start_time: string;
          status: Database["public"]["Enums"]["appointment_status"];
          amount_paid: number;
          payment_status: Database["public"]["Enums"]["payment_status"];
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          appointment_number?: string;
          customer_id: string;
          customer_name: string;
          customer_email?: string | null;
          customer_phone?: string | null;
          service_id: string;
          service_name: string;
          duration_minutes: number;
          price: number;
          assigned_to?: string | null;
          scheduled_date: string;
          start_time: string;
          status?: Database["public"]["Enums"]["appointment_status"];
          amount_paid?: number;
          payment_status?: Database["public"]["Enums"]["payment_status"];
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          appointment_number?: string;
          customer_id?: string;
          customer_name?: string;
          customer_email?: string | null;
          customer_phone?: string | null;
          service_id?: string;
          service_name?: string;
          duration_minutes?: number;
          price?: number;
          assigned_to?: string | null;
          scheduled_date?: string;
          start_time?: string;
          status?: Database["public"]["Enums"]["appointment_status"];
          amount_paid?: number;
          payment_status?: Database["public"]["Enums"]["payment_status"];
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_business_customer_fkey";
            columns: ["business_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "appointments_business_service_fkey";
            columns: ["business_id", "service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      services: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          category: string;
          description: string | null;
          price: number;
          duration_minutes: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          category: string;
          description?: string | null;
          price: number;
          duration_minutes: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          name?: string;
          category?: string;
          description?: string | null;
          price?: number;
          duration_minutes?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "services_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      business_invitations: {
        Row: {
          id: string;
          business_id: string;
          email: string;
          role: Database["public"]["Enums"]["business_role"];
          token: string;
          status: "pending" | "accepted" | "revoked";
          invited_by: string | null;
          accepted_by: string | null;
          accepted_at: string | null;
          expires_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          email: string;
          role?: Database["public"]["Enums"]["business_role"];
          token?: string;
          status?: "pending" | "accepted" | "revoked";
          invited_by?: string | null;
          accepted_by?: string | null;
          accepted_at?: string | null;
          expires_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          email?: string;
          role?: Database["public"]["Enums"]["business_role"];
          token?: string;
          status?: "pending" | "accepted" | "revoked";
          invited_by?: string | null;
          accepted_by?: string | null;
          accepted_at?: string | null;
          expires_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_invitations_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_invitations_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_invitations_accepted_by_fkey";
            columns: ["accepted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      business_modules: {
        Row: {
          business_id: string;
          module_key: string;
          created_at: string;
        };
        Insert: {
          business_id: string;
          module_key: string;
          created_at?: string;
        };
        Update: {
          business_id?: string;
          module_key?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_modules_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_modules_module_key_fkey";
            columns: ["module_key"];
            isOneToOne: false;
            referencedRelation: "module_catalog";
            referencedColumns: ["module_key"];
          },
        ];
      };
      customers: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          email: string | null;
          phone: string | null;
          total_orders: number;
          total_spending: number;
          company_name: string | null;
          website: string | null;
          account_status: string;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          email?: string | null;
          phone?: string | null;
          total_orders?: number;
          total_spending?: number;
          company_name?: string | null;
          website?: string | null;
          account_status?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          name?: string;
          email?: string | null;
          phone?: string | null;
          total_orders?: number;
          total_spending?: number;
          company_name?: string | null;
          website?: string | null;
          account_status?: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          sku: string;
          description: string | null;
          category: string;
          selling_price: number;
          cost_price: number;
          available_stock: number;
          low_stock_threshold: number;
          is_active: boolean;
          item_type: "finished_good" | "raw_material" | "component";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          sku: string;
          description?: string | null;
          category: string;
          selling_price: number;
          cost_price: number;
          available_stock?: number;
          low_stock_threshold?: number;
          is_active?: boolean;
          item_type?: "finished_good" | "raw_material" | "component";
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          name?: string;
          sku?: string;
          description?: string | null;
          category?: string;
          selling_price?: number;
          cost_price?: number;
          available_stock?: number;
          low_stock_threshold?: number;
          is_active?: boolean;
          item_type?: "finished_good" | "raw_material" | "component";
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          id: string;
          business_id: string;
          order_number: string;
          customer_id: string;
          customer_name: string;
          customer_email: string | null;
          customer_phone: string | null;
          subtotal: number;
          discount_amount: number;
          total_amount: number;
          amount_paid: number;
          status: Database["public"]["Enums"]["order_status"];
          payment_status: Database["public"]["Enums"]["payment_status"];
          service_type: Database["public"]["Enums"]["restaurant_service_type"] | null;
          delivery_address: string | null;
          service_fee: number;
          checkout_idempotency_key: string | null;
          order_date: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          order_number?: string;
          customer_id: string;
          customer_name: string;
          customer_email?: string | null;
          customer_phone?: string | null;
          subtotal: number;
          discount_amount?: number;
          total_amount: number;
          amount_paid?: number;
          status?: Database["public"]["Enums"]["order_status"];
          payment_status?: Database["public"]["Enums"]["payment_status"];
          service_type?: Database["public"]["Enums"]["restaurant_service_type"] | null;
          delivery_address?: string | null;
          service_fee?: number;
          checkout_idempotency_key?: string | null;
          order_date?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          order_number?: string;
          customer_id?: string;
          customer_name?: string;
          customer_email?: string | null;
          customer_phone?: string | null;
          subtotal?: number;
          discount_amount?: number;
          total_amount?: number;
          amount_paid?: number;
          status?: Database["public"]["Enums"]["order_status"];
          payment_status?: Database["public"]["Enums"]["payment_status"];
          service_type?: Database["public"]["Enums"]["restaurant_service_type"] | null;
          delivery_address?: string | null;
          service_fee?: number;
          checkout_idempotency_key?: string | null;
          order_date?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_business_customer_fkey";
            columns: ["business_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      order_items: {
        Row: {
          id: string;
          business_id: string;
          order_id: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          quantity: number;
          unit_price: number;
          line_total: number;
        };
        Insert: {
          id?: string;
          business_id: string;
          order_id: string;
          product_id: string;
          product_name: string;
          product_sku: string;
          quantity: number;
          unit_price: number;
          line_total: number;
        };
        Update: {
          id?: string;
          business_id?: string;
          order_id?: string;
          product_id?: string;
          product_name?: string;
          product_sku?: string;
          quantity?: number;
          unit_price?: number;
          line_total?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_business_order_fkey";
            columns: ["business_id", "order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "order_items_business_product_fkey";
            columns: ["business_id", "product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      inventory_movements: {
        Row: {
          id: string;
          business_id: string;
          product_id: string | null;
          product_name: string;
          product_sku: string;
          product_category: string;
          movement_type: string;
          previous_quantity: number;
          change_quantity: number;
          updated_quantity: number;
          reason: string;
          order_id: string | null;
          order_number: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          product_id?: string | null;
          product_name: string;
          product_sku: string;
          product_category: string;
          movement_type: string;
          previous_quantity: number;
          change_quantity: number;
          updated_quantity: number;
          reason: string;
          order_id?: string | null;
          order_number?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          product_id?: string | null;
          product_name?: string;
          product_sku?: string;
          product_category?: string;
          movement_type?: string;
          previous_quantity?: number;
          change_quantity?: number;
          updated_quantity?: number;
          reason?: string;
          order_id?: string | null;
          order_number?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_movements_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      business_insight_reports: {
        Row: {
          id: string;
          business_id: string;
          created_by: string | null;
          ai_provider: "rules" | "gemini" | "groq";
          insight_count: number;
          priority_order: Json;
          scheduled_for: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          created_by?: string | null;
          ai_provider?: "rules" | "gemini" | "groq";
          insight_count?: number;
          priority_order?: Json;
          scheduled_for?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          created_by?: string | null;
          ai_provider?: "rules" | "gemini" | "groq";
          insight_count?: number;
          priority_order?: Json;
          scheduled_for?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_insight_reports_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_insight_reports_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      business_insights: {
        Row: {
          id: string;
          business_id: string;
          report_id: string;
          kind:
            | "low_stock"
            | "sales_decline"
            | "sales_growth"
            | "best_seller"
            | "inactive_customers";
          priority: "high" | "medium" | "positive";
          priority_rank: number;
          title: string;
          finding: string;
          evidence: Json;
          recommendation: string;
          action_type:
            | "receive_stock"
            | "review_inventory"
            | "review_orders"
            | "review_products"
            | "review_customers";
          action_title: string;
          action_payload: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          report_id: string;
          kind:
            | "low_stock"
            | "sales_decline"
            | "sales_growth"
            | "best_seller"
            | "inactive_customers";
          priority: "high" | "medium" | "positive";
          priority_rank?: number;
          title: string;
          finding: string;
          evidence: Json;
          recommendation: string;
          action_type:
            | "receive_stock"
            | "review_inventory"
            | "review_orders"
            | "review_products"
            | "review_customers";
          action_title: string;
          action_payload?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          report_id?: string;
          kind?:
            | "low_stock"
            | "sales_decline"
            | "sales_growth"
            | "best_seller"
            | "inactive_customers";
          priority?: "high" | "medium" | "positive";
          priority_rank?: number;
          title?: string;
          finding?: string;
          evidence?: Json;
          recommendation?: string;
          action_type?:
            | "receive_stock"
            | "review_inventory"
            | "review_orders"
            | "review_products"
            | "review_customers";
          action_title?: string;
          action_payload?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_insights_business_report_fkey";
            columns: ["business_id", "report_id"];
            isOneToOne: false;
            referencedRelation: "business_insight_reports";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      business_insight_actions: {
        Row: {
          id: string;
          business_id: string;
          insight_id: string;
          action_type:
            | "receive_stock"
            | "review_inventory"
            | "review_orders"
            | "review_products"
            | "review_customers";
          title: string;
          reason: string;
          payload: Json;
          status: "pending" | "approved" | "rejected";
          created_by: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          applied_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          insight_id: string;
          action_type:
            | "receive_stock"
            | "review_inventory"
            | "review_orders"
            | "review_products"
            | "review_customers";
          title: string;
          reason: string;
          payload?: Json;
          status?: "pending" | "approved" | "rejected";
          created_by?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          applied_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          insight_id?: string;
          action_type?:
            | "receive_stock"
            | "review_inventory"
            | "review_orders"
            | "review_products"
            | "review_customers";
          title?: string;
          reason?: string;
          payload?: Json;
          status?: "pending" | "approved" | "rejected";
          created_by?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          applied_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_insight_actions_business_insight_fkey";
            columns: ["business_id", "insight_id"];
            isOneToOne: false;
            referencedRelation: "business_insights";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "business_insight_actions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_insight_actions_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      business_members: {
        Row: {
          business_id: string;
          user_id: string;
          role: Database["public"]["Enums"]["business_role"];
          created_at: string;
        };
        Insert: {
          business_id: string;
          user_id: string;
          role?: Database["public"]["Enums"]["business_role"];
          created_at?: string;
        };
        Update: {
          business_id?: string;
          user_id?: string;
          role?: Database["public"]["Enums"]["business_role"];
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_members_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      record_payment_transaction_status: {
        Args: {
          p_business_id: string;
          p_transaction_id: string;
          p_next_status: Database["public"]["Enums"]["payment_transaction_status"];
          p_provider_reference?: string | null;
          p_failure_reason?: string | null;
          p_refund_amount?: number | null;
          p_event_id?: string | null;
          p_event_type?: string | null;
        };
        Returns: Database["public"]["Tables"]["payment_transactions"]["Row"];
      };
      place_storefront_order: {
        Args: {
          p_store_slug: string;
          p_idempotency_key: string;
          p_customer_name: string;
          p_customer_email: string | null;
          p_customer_phone: string | null;
          p_shipping_address: string;
          p_shipping_method: string;
          p_shipping_cost: number;
          p_payment_mode: string;
          p_items: Json;
        };
        Returns: Json;
      };
      upsert_order_shipment: {
        Args: {
          p_business_id: string;
          p_order_id: string;
          p_carrier: string;
          p_tracking_number: string | null;
          p_shipping_method: string;
          p_shipping_address: string;
          p_shipping_cost: number;
          p_status: Database["public"]["Enums"]["fulfillment_status"];
          p_notes: string | null;
        };
        Returns: Database["public"]["Tables"]["order_shipments"]["Row"];
      };
      create_order_return: {
        Args: {
          p_business_id: string;
          p_order_id: string;
          p_reason: string;
          p_refund_amount: number;
          p_restock_inventory: boolean;
          p_notes: string | null;
          p_items: Json;
        };
        Returns: Database["public"]["Tables"]["order_returns"]["Row"];
      };
      transition_order_return: {
        Args: {
          p_business_id: string;
          p_return_id: string;
          p_next_status: Database["public"]["Enums"]["return_status"];
        };
        Returns: Database["public"]["Tables"]["order_returns"]["Row"];
      };
      transition_table_reservation: {
        Args: {
          p_business_id: string;
          p_reservation_id: string;
          p_next_status: Database["public"]["Enums"]["reservation_status"];
        };
        Returns: Database["public"]["Tables"]["table_reservations"]["Row"];
      };
      transition_kitchen_ticket: {
        Args: {
          p_business_id: string;
          p_ticket_id: string;
          p_next_status: Database["public"]["Enums"]["kitchen_ticket_status"];
        };
        Returns: Database["public"]["Tables"]["kitchen_tickets"]["Row"];
      };
      assign_production_resources: {
        Args: {
          p_business_id: string;
          p_order_id: string;
          p_machine_id: string | null;
          p_worker_id: string | null;
          p_scheduled_date: string | null;
        };
        Returns: Database["public"]["Tables"]["production_orders"]["Row"];
      };
      record_quality_inspection: {
        Args: {
          p_business_id: string;
          p_production_order_id: string;
          p_accepted_quantity: number;
          p_rejected_quantity: number;
          p_decision: string;
          p_defect_notes: string | null;
        };
        Returns: Database["public"]["Tables"]["quality_inspections"]["Row"];
      };
      create_purchase_order: {
        Args: {
          p_business_id: string;
          p_supplier_id: string;
          p_expected_delivery: string | null;
          p_notes: string | null;
          p_items: Json;
        };
        Returns: Database["public"]["Tables"]["purchase_orders"]["Row"];
      };
      transition_purchase_order: {
        Args: {
          p_business_id: string;
          p_po_id: string;
          p_next_status: Database["public"]["Enums"]["purchase_order_status"];
        };
        Returns: Database["public"]["Tables"]["purchase_orders"]["Row"];
      };
      create_business: {
        Args: {
          p_name: string;
          p_business_type: Database["public"]["Enums"]["business_type"];
          p_description: string | null;
        };
        Returns: string;
      };
      create_business_for_industry: {
        Args: {
          p_name: string;
          p_industry_key: string;
          p_description: string | null;
        };
        Returns: string;
      };
      delete_business: {
        Args: { p_business_id: string };
        Returns: boolean;
      };
      get_business_team_members: {
        Args: { p_business_id: string };
        Returns: {
          user_id: string;
          full_name: string | null;
          email: string | null;
          role: Database["public"]["Enums"]["business_role"];
          joined_at: string;
        }[];
      };
      get_business_invitation_preview: {
        Args: { p_token: string };
        Returns: {
          invitation_id: string;
          business_id: string;
          business_name: string;
          email: string;
          role: Database["public"]["Enums"]["business_role"];
          status: string;
          expires_at: string;
        }[];
      };
      accept_business_invitation: {
        Args: { p_token: string };
        Returns: string;
      };
      set_business_module_enabled: {
        Args: {
          p_business_id: string;
          p_module_key: string;
          p_enabled: boolean;
        };
        Returns: boolean;
      };
      can_view_profile: {
        Args: { p_profile_id: string };
        Returns: boolean;
      };
      is_business_admin: {
        Args: { p_business_id: string };
        Returns: boolean;
      };
      is_business_member: {
        Args: { p_business_id: string };
        Returns: boolean;
      };
      is_business_owner: {
        Args: { p_business_id: string };
        Returns: boolean;
      };
      save_order: {
        Args: {
          p_business_id: string;
          p_order_id: string | null;
          p_customer_id: string;
          p_items: Json;
          p_discount_amount: number;
          p_amount_paid: number;
          p_order_date: string;
        };
        Returns: Database["public"]["Tables"]["orders"]["Row"];
      };
      update_order_status: {
        Args: {
          p_business_id: string;
          p_order_id: string;
          p_status: Database["public"]["Enums"]["order_status"];
          p_amount_paid: number;
        };
        Returns: Database["public"]["Tables"]["orders"]["Row"];
      };
      adjust_product_stock: {
        Args: {
          p_business_id: string;
          p_product_id: string;
          p_change_quantity: number;
          p_movement_type: string;
          p_reason: string;
        };
        Returns: Database["public"]["Tables"]["products"]["Row"];
      };
      get_business_assistant_context: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      get_business_dashboard_overview: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      generate_business_insight_report: {
        Args: { p_business_id: string; p_scheduled_for?: string | null };
        Returns: Json;
      };
      prioritize_business_insights: {
        Args: {
          p_business_id: string;
          p_report_id: string;
          p_ordered_insight_ids: string[];
          p_provider: string;
        };
        Returns: boolean;
      };
      save_bill_of_materials: {
        Args: {
          p_business_id: string;
          p_product_id: string;
          p_notes: string | null;
          p_items: Json;
        };
        Returns: Database["public"]["Tables"]["bill_of_materials"]["Row"];
      };
      create_production_order: {
        Args: {
          p_business_id: string;
          p_product_id: string;
          p_quantity: number;
          p_deadline: string;
          p_assigned_to: string | null;
          p_notes: string | null;
        };
        Returns: Database["public"]["Tables"]["production_orders"]["Row"];
      };
      transition_production_order: {
        Args: {
          p_business_id: string;
          p_order_id: string;
          p_next_status: Database["public"]["Enums"]["production_status"];
        };
        Returns: Database["public"]["Tables"]["production_orders"]["Row"];
      };
      get_manufacturing_dashboard_overview: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      get_manufacturing_assistant_context: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      save_content_post: {
        Args: {
          p_business_id: string;
          p_post_id: string | null;
          p_customer_id: string;
          p_campaign_id: string | null;
          p_deliverable_id: string | null;
          p_task_id: string | null;
          p_title: string;
          p_caption: string | null;
          p_channel: string;
          p_publish_date: string;
          p_publish_time: string | null;
          p_assigned_to: string | null;
          p_status: Database["public"]["Enums"]["content_status"];
        };
        Returns: Database["public"]["Tables"]["content_posts"]["Row"];
      };
      update_content_post_status: {
        Args: {
          p_business_id: string;
          p_post_id: string;
          p_status: Database["public"]["Enums"]["content_status"];
        };
        Returns: Database["public"]["Tables"]["content_posts"]["Row"];
      };
      save_campaign_metric: {
        Args: {
          p_business_id: string;
          p_metric_id: string | null;
          p_campaign_id: string;
          p_channel: string;
          p_metric_date: string;
          p_impressions: number;
          p_reach: number;
          p_engagement: number;
          p_clicks: number;
          p_conversions: number;
          p_spend: number;
          p_attributed_revenue: number;
          p_notes: string | null;
        };
        Returns: Database["public"]["Tables"]["campaign_channel_metrics"]["Row"];
      };
      save_deliverable: {
        Args: {
          p_business_id: string;
          p_deliverable_id: string | null;
          p_customer_id: string;
          p_campaign_id: string | null;
          p_task_id: string | null;
          p_title: string;
          p_description: string | null;
          p_deliverable_type: Database["public"]["Enums"]["deliverable_type"];
          p_assigned_to: string | null;
          p_due_date: string | null;
          p_status: Database["public"]["Enums"]["deliverable_status"];
        };
        Returns: Database["public"]["Tables"]["deliverables"]["Row"];
      };
      submit_deliverable_version: {
        Args: {
          p_business_id: string;
          p_deliverable_id: string;
          p_notes: string | null;
          p_file_path: string | null;
          p_file_name: string | null;
          p_file_mime_type: string | null;
          p_file_size_bytes: number | null;
          p_external_url: string | null;
          p_submit_for_review?: boolean;
        };
        Returns: Database["public"]["Tables"]["deliverables"]["Row"];
      };
      get_deliverable_client_review: {
        Args: { p_review_token: string };
        Returns: Json;
      };
      submit_client_deliverable_decision: {
        Args: {
          p_review_token: string;
          p_reviewer_name: string;
          p_reviewer_email: string | null;
          p_decision: string;
          p_comment: string | null;
        };
        Returns: Json;
      };
      add_agency_deliverable_comment: {
        Args: {
          p_business_id: string;
          p_deliverable_id: string;
          p_comment: string;
        };
        Returns: Database["public"]["Tables"]["deliverable_reviews"]["Row"];
      };
      get_agency_dashboard_overview: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      get_agency_assistant_context: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      save_campaign: {
        Args: {
          p_business_id: string;
          p_campaign_id: string | null;
          p_customer_id: string;
          p_name: string;
          p_objective: string | null;
          p_channels: string[];
          p_budget: number;
          p_spent: number;
          p_lead_id: string | null;
          p_start_date: string;
          p_deadline: string;
          p_status: Database["public"]["Enums"]["campaign_status"];
          p_notes: string | null;
        };
        Returns: Database["public"]["Tables"]["campaigns"]["Row"];
      };
      save_campaign_task: {
        Args: {
          p_business_id: string;
          p_task_id: string | null;
          p_campaign_id: string;
          p_title: string;
          p_description: string | null;
          p_channel: string | null;
          p_assigned_to: string | null;
          p_priority: Database["public"]["Enums"]["task_priority"];
          p_status: Database["public"]["Enums"]["task_status"];
          p_due_date: string | null;
        };
        Returns: Database["public"]["Tables"]["campaign_tasks"]["Row"];
      };
      update_campaign_task_status: {
        Args: {
          p_business_id: string;
          p_task_id: string;
          p_status: Database["public"]["Enums"]["task_status"];
        };
        Returns: Database["public"]["Tables"]["campaign_tasks"]["Row"];
      };
      start_time_timer: {
        Args: {
          p_business_id: string;
          p_engagement_id: string;
          p_task_id: string | null;
          p_description: string;
          p_is_billable?: boolean;
        };
        Returns: Database["public"]["Tables"]["time_entries"]["Row"];
      };
      stop_time_timer: {
        Args: {
          p_business_id: string;
          p_entry_id: string;
        };
        Returns: Database["public"]["Tables"]["time_entries"]["Row"];
      };
      log_manual_time_entry: {
        Args: {
          p_business_id: string;
          p_engagement_id: string;
          p_task_id: string | null;
          p_entry_date: string;
          p_duration_minutes: number;
          p_description: string;
          p_is_billable?: boolean;
        };
        Returns: Database["public"]["Tables"]["time_entries"]["Row"];
      };
      update_assigned_task_status: {
        Args: {
          p_business_id: string;
          p_task_id: string;
          p_status: Database["public"]["Enums"]["task_status"];
        };
        Returns: Database["public"]["Tables"]["engagement_tasks"]["Row"];
      };
      add_task_comment: {
        Args: {
          p_business_id: string;
          p_task_id: string;
          p_body: string;
        };
        Returns: Database["public"]["Tables"]["task_comments"]["Row"];
      };
      save_engagement_invoice: {
        Args: {
          p_business_id: string;
          p_invoice_id: string | null;
          p_engagement_id: string;
          p_invoice_number: string;
          p_title: string;
          p_amount: number;
          p_amount_paid: number;
          p_issue_date: string;
          p_due_date: string;
          p_notes: string | null;
        };
        Returns: Database["public"]["Tables"]["engagement_invoices"]["Row"];
      };
      record_invoice_payment: {
        Args: {
          p_business_id: string;
          p_invoice_id: string;
          p_amount_paid: number;
        };
        Returns: Database["public"]["Tables"]["engagement_invoices"]["Row"];
      };
      get_consulting_dashboard_overview: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      get_consulting_assistant_context: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      save_engagement: {
        Args: {
          p_business_id: string;
          p_engagement_id: string | null;
          p_customer_id: string;
          p_title: string;
          p_objective: string | null;
          p_description: string | null;
          p_lead_id: string | null;
          p_start_date: string;
          p_deadline: string;
          p_status: Database["public"]["Enums"]["engagement_status"];
          p_fee_amount: number;
          p_amount_paid: number;
          p_invoice_number: string | null;
        };
        Returns: Database["public"]["Tables"]["engagements"]["Row"];
      };
      update_engagement_billing: {
        Args: {
          p_business_id: string;
          p_engagement_id: string;
          p_status: Database["public"]["Enums"]["engagement_status"];
          p_amount_paid: number;
          p_invoice_number: string | null;
        };
        Returns: Database["public"]["Tables"]["engagements"]["Row"];
      };
      save_engagement_task: {
        Args: {
          p_business_id: string;
          p_task_id: string | null;
          p_engagement_id: string;
          p_title: string;
          p_description: string | null;
          p_assigned_to: string | null;
          p_priority: Database["public"]["Enums"]["task_priority"];
          p_status: Database["public"]["Enums"]["task_status"];
          p_due_date: string | null;
        };
        Returns: Database["public"]["Tables"]["engagement_tasks"]["Row"];
      };
      get_service_dashboard_overview: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      get_service_assistant_context: {
        Args: { p_business_id: string };
        Returns: Json;
      };
      save_appointment: {
        Args: {
          p_business_id: string;
          p_appointment_id: string | null;
          p_customer_id: string;
          p_service_id: string;
          p_assigned_to: string | null;
          p_scheduled_date: string;
          p_start_time: string;
          p_amount_paid: number;
          p_notes: string | null;
        };
        Returns: Database["public"]["Tables"]["appointments"]["Row"];
      };
      update_appointment_status: {
        Args: {
          p_business_id: string;
          p_appointment_id: string;
          p_status: Database["public"]["Enums"]["appointment_status"];
          p_amount_paid: number;
        };
        Returns: Database["public"]["Tables"]["appointments"]["Row"];
      };
      decide_business_insight_action: {
        Args: {
          p_business_id: string;
          p_action_id: string;
          p_decision: string;
        };
        Returns: Database["public"]["Tables"]["business_insight_actions"]["Row"];
      };
    };
    Enums: {
      payment_gateway_provider: "sandbox" | "razorpay";
      payment_transaction_status: "pending" | "succeeded" | "failed" | "refunded" | "partially_refunded";
      fulfillment_status: "unfulfilled" | "packed" | "shipped" | "in_transit" | "delivered" | "failed";
      return_status: "requested" | "approved" | "received" | "refunded" | "rejected";
      restaurant_service_type: "dine_in" | "takeaway" | "delivery";
      dining_table_status: "available" | "occupied" | "reserved" | "cleaning";
      reservation_status: "pending" | "confirmed" | "seated" | "completed" | "cancelled" | "no_show";
      kitchen_ticket_status: "queued" | "preparing" | "ready" | "served" | "cancelled";
      kitchen_ticket_priority: "normal" | "high" | "rush";
      machine_status: "available" | "in_use" | "maintenance" | "offline";
      production_cost_type: "labor" | "machine" | "overhead" | "other";
      purchase_order_status: "draft" | "ordered" | "received" | "cancelled";
      appointment_status:
        | "pending"
        | "confirmed"
        | "completed"
        | "cancelled"
        | "no_show";
      engagement_status:
        | "upcoming"
        | "active"
        | "on_hold"
        | "completed"
        | "cancelled";
      task_priority: "low" | "medium" | "high";
      task_status: "todo" | "in_progress" | "review" | "done";
      business_role: "owner" | "admin" | "member";
      business_type: "retail" | "restaurant" | "services" | "other";
      campaign_status:
        | "planning"
        | "active"
        | "paused"
        | "completed"
        | "cancelled";
      content_status:
        | "planned"
        | "in_progress"
        | "ready_for_review"
        | "approved"
        | "scheduled"
        | "published";
      deliverable_status:
        | "draft"
        | "in_progress"
        | "ready_for_review"
        | "changes_requested"
        | "approved"
        | "completed";
      deliverable_type:
        | "design"
        | "social_creative"
        | "video"
        | "copy_content"
        | "presentation"
        | "other";
      order_status:
        | "pending"
        | "confirmed"
        | "processing"
        | "shipped"
        | "delivered"
        | "cancelled";
      payment_status: "paid" | "unpaid" | "partially_paid";
      production_status: "planned" | "in_progress" | "completed" | "cancelled";
    };
    CompositeTypes: Record<string, never>;
  };
};

export type BusinessRole = Database["public"]["Enums"]["business_role"];
export type BusinessType = Database["public"]["Enums"]["business_type"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Business = Database["public"]["Tables"]["businesses"]["Row"];
export type BusinessMember =
  Database["public"]["Tables"]["business_members"]["Row"];
