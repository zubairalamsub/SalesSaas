-- Row-Level Security migration
-- Run after EF Core migrations/EnsureCreated have built the schema.
-- Applies tenant isolation on every tenant-owned table as defense-in-depth.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
DECLARE
    t TEXT;
    tenant_tables TEXT[] := ARRAY[
        'tenant_user', 'refresh_token',
        'role', 'role_permission', 'tenant_user_role', 'tenant_user_scope',
        'tenant_menu_override',
        'tenant_setting',
        'category', 'brand', 'uom', 'product', 'product_variant',
        'price_list', 'price_list_item',
        'product_barcode', 'scan_entity',
        'warehouse', 'stock_movement', 'stock_level', 'stock_reservation', 'batch',
        'customer', 'sales_order', 'sales_order_line',
        'invoice', 'invoice_line', 'payment', 'payment_allocation',
        'supplier', 'purchase_order', 'purchase_order_line',
        'goods_receipt', 'goods_receipt_line'
    ];
BEGIN
    FOREACH t IN ARRAY tenant_tables LOOP
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = t AND table_schema = 'public') THEN
            EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
            EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
            EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
            EXECUTE format(
                'CREATE POLICY tenant_isolation ON %I
                    USING      (tenant_id = current_setting(''app.tenant_id'', true)::uuid)
                    WITH CHECK (tenant_id = current_setting(''app.tenant_id'', true)::uuid)', t);
        END IF;
    END LOOP;
END $$;

-- Role policy permits platform-role rows (tenant_id IS NULL) to be visible to any tenant for inheritance,
-- while tenant rows are still isolated.
DROP POLICY IF EXISTS tenant_isolation ON role;
CREATE POLICY tenant_isolation ON role
    USING      (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid)
    WITH CHECK (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid);

-- Label templates: system templates (tenant_id NULL) are readable to all tenants.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'label_template' AND table_schema = 'public') THEN
        ALTER TABLE label_template ENABLE ROW LEVEL SECURITY;
        ALTER TABLE label_template FORCE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS tenant_isolation ON label_template;
        CREATE POLICY tenant_isolation ON label_template
            USING      (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid)
            WITH CHECK (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true)::uuid);
    END IF;
END $$;

-- Application role: used by EF Core connection; does not bypass RLS.
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
        CREATE ROLE app_user NOBYPASSRLS;
    END IF;
END $$;
