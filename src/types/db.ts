/**
 * Database types for Circuit Cart.
 *
 * Hand-written to match supabase/migrations. Once the Supabase project exists you can
 * replace the `Database` part with generated types:
 *   npx supabase gen types typescript --project-id <id> > src/types/supabase.ts
 * The friendly types at the bottom (Product, Order, ...) are what the UI should import.
 *
 * Money is always integer centavos (PHP). Use formatPeso() from src/lib/money.ts to show it.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type UserRole = 'customer' | 'admin';
export type OrderStatus = 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled';

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; full_name: string | null; role: UserRole; created_at: string };
        Insert: never; // created by the signup trigger
        Update: { full_name?: string | null };
        Relationships: [];
      };
      categories: {
        Row: { id: number; name: string; slug: string; sort_order: number };
        Insert: { name: string; slug: string; sort_order?: number };
        Update: { name?: string; slug?: string; sort_order?: number };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          slug: string;
          name: string;
          brand: string;
          description: string;
          specs: Json;
          price_cents: number;
          compare_at_cents: number | null;
          stock: number;
          category_id: number;
          images: string[];
          is_active: boolean;
          is_featured: boolean;
          search: unknown; // generated full-text column; filter only, never select it
          created_at: string;
          updated_at: string;
        };
        Insert: {
          slug: string;
          name: string;
          brand: string;
          description?: string;
          specs?: Json;
          price_cents: number;
          compare_at_cents?: number | null;
          stock?: number;
          category_id: number;
          images?: string[];
          is_active?: boolean;
          is_featured?: boolean;
        };
        Update: Partial<Database['public']['Tables']['products']['Insert']>;
        Relationships: [
          {
            foreignKeyName: 'products_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      cart_items: {
        Row: { user_id: string; product_id: string; qty: number; added_at: string };
        Insert: { user_id: string; product_id: string; qty: number };
        Update: { qty?: number };
        Relationships: [
          {
            foreignKeyName: 'cart_items_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      orders: {
        Row: {
          id: string;
          user_id: string;
          status: OrderStatus;
          subtotal_cents: number;
          shipping_cents: number;
          total_cents: number;
          currency: string;
          stripe_session_id: string | null;
          stripe_payment_intent: string | null;
          shipping_address: Json | null;
          stock_issue: boolean;
          created_at: string;
          paid_at: string | null;
          updated_at: string;
        };
        Insert: never; // only through create_pending_order()
        // Signed-in admins may change `status` only (RLS + column grant). The other fields are
        // written by the server with the service role during checkout (src/lib/orders-repo.ts).
        Update: { status?: OrderStatus; stripe_session_id?: string | null; shipping_address?: Json | null };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: number;
          order_id: string;
          product_id: string | null;
          product_name: string;
          unit_price_cents: number;
          qty: number;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      admin_order_counts: {
        Args: Record<string, never>;
        Returns: { status: OrderStatus; orders: number; stock_issues: number }[];
      };
      sales_by_day: {
        Args: { p_days?: number };
        Returns: { day: string; orders: number; revenue_cents: number }[];
      };
      create_pending_order: {
        Args: {
          p_user_id: string;
          p_items: Json;
          p_shipping_cents?: number;
          p_shipping_address?: Json | null;
        };
        Returns: string;
      };
      mark_order_paid: {
        Args: { p_order_id: string; p_session_id: string; p_payment_intent?: string | null };
        Returns: boolean;
      };
      cart_add_item: { Args: { p_product_id: string; p_qty?: number }; Returns: number };
      cart_set_qty: { Args: { p_product_id: string; p_qty: number }; Returns: number };
      cart_merge_guest: {
        Args: { p_items: Json };
        Returns: { product_id: string; qty: number; result: CartMergeResult }[];
      };
    };
    Enums: { user_role: UserRole; order_status: OrderStatus };
    CompositeTypes: { [_ in never]: never };
  };
};

// ---------------------------------------------------------------------------
// Friendly types for the UI
// ---------------------------------------------------------------------------
type Tables = Database['public']['Tables'];

export type Category = Tables['categories']['Row'];
export type Profile = Tables['profiles']['Row'];
export type Order = Tables['orders']['Row'];
export type OrderItem = Tables['order_items']['Row'];

/** Product as stored. `specs` is a flat label → value map, e.g. { "Battery": "8 h" }. */
export type Product = Omit<Tables['products']['Row'], 'specs' | 'search'> & { specs: Record<string, string> };

/** Product with its category, as returned by the catalog queries. */
export type ProductWithCategory = Product & { category: Pick<Category, 'name' | 'slug'> };

export type OrderWithItems = Order & { items: OrderItem[] };

export type ProductSort = 'newest' | 'price-asc' | 'price-desc' | 'name';

export type ProductFilters = {
  q?: string; // search words
  category?: string; // category slug
  brands?: string[];
  minPrice?: number; // pesos (not centavos), as typed by the user
  maxPrice?: number; // pesos
  inStockOnly?: boolean;
  sort?: ProductSort;
  page?: number; // 1-based
  pageSize?: number; // default 12, max 48
};

/** Lowest and highest price in centavos (see getPriceRange). */
export type PriceRange = { minCents: number; maxCents: number };

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number };

/** One line in the cart, same shape for guests (localStorage) and signed-in users. */
export type CartLine = { productId: string; qty: number };

/** Product fields the cart page needs. */
export type CartProduct = Pick<
  Product,
  'id' | 'slug' | 'name' | 'brand' | 'price_cents' | 'compare_at_cents' | 'stock' | 'images'
>;

/**
 * ok           ready to check out
 * low_stock    qty is more than the stock now (`product.stock` left): ask the user to lower it
 * out_of_stock stock is 0
 * unavailable  product was hidden or deleted (`product` is null when deleted/hidden)
 */
export type CartLineStatus = 'ok' | 'low_stock' | 'out_of_stock' | 'unavailable';

export type CartLineView = {
  productId: string;
  qty: number;
  product: CartProduct | null;
  status: CartLineStatus;
  lineTotalCents: number; // 0 unless status is 'ok'
};

/** The signed-in user's cart, as returned by every cart server action. */
export type CartView = {
  lines: CartLineView[]; // oldest first
  itemCount: number; // total pieces, for the header badge
  subtotalCents: number; // 'ok' lines only; shipping is added at checkout
  hasProblems: boolean; // some line is not 'ok': checkout would be refused
  checkoutLines: CartLine[]; // the 'ok' lines, ready for startCheckout()
};

/** What happened to one guest line when it was merged into the account cart. */
export type CartMergeResult = 'added' | 'merged' | 'capped' | 'unavailable' | 'out_of_stock' | 'cart_full';
