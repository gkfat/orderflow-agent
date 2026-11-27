/**
 * Seeds simulated master data (products, customers, demo users). Safe to re-run: upserts by natural key.
 * All data is fictional. Usage: pnpm db:seed
 */
import pg from 'pg';

type ProductSeed = [sku: string, name: string, unit: string, listPrice: number, maxDiscountRate: number, moq: number, maxOrderQty: number, leadTimeDays: number, active: boolean];

const PRODUCTS: ProductSeed[] = [
    ['BLT-M6-20', 'M6x20 不鏽鋼六角螺栓', 'pcs', 1.8, 0.1, 100, 50000, 5, true],
    ['BLT-M8-30', 'M8x30 不鏽鋼六角螺栓', 'pcs', 2.5, 0.1, 100, 50000, 7, true],
    ['BLT-M10-40', 'M10x40 高張力螺栓', 'pcs', 4.2, 0.08, 100, 30000, 10, true],
    ['NUT-M8', 'M8 不鏽鋼六角螺帽', 'pcs', 0.9, 0.12, 200, 100000, 5, true],
    ['WSH-M8', 'M8 平華司', 'pcs', 0.3, 0.15, 500, 200000, 5, true],
    ['BRG-6204', '6204ZZ 深溝滾珠軸承', 'pcs', 68, 0.1, 10, 5000, 14, true],
    ['BRG-6305', '6305-2RS 深溝滾珠軸承', 'pcs', 115, 0.1, 10, 3000, 14, true],
    ['BLT-V-A42', 'A42 三角皮帶', 'pcs', 160, 0.05, 5, 1000, 10, true],
    ['CPL-L075', 'L075 爪型聯軸器', 'set', 420, 0.05, 2, 500, 21, true],
    ['SNS-PRX-M12', 'M12 近接感測器 (NPN)', 'pcs', 380, 0.08, 5, 2000, 14, true],
    ['CYL-SC32-100', 'SC32x100 標準氣壓缸', 'pcs', 1250, 0.06, 1, 300, 21, true],
    ['VLV-4V210', '4V210-08 電磁閥', 'pcs', 520, 0.08, 2, 1000, 14, true],
    ['GRS-EP2-400', 'EP2 鋰基潤滑脂 400g', 'tube', 135, 0.1, 12, 2400, 7, true],
    ['BLT-M8-30-OLD', 'M8x30 鍍鋅螺栓（停產）', 'pcs', 1.6, 0.1, 100, 50000, 7, false],
];

const SALES_A = '業務 陳怡君';
const SALES_B = '業務 林志豪';

// [companyName, email, contactName, initial owner (only applied while the customer is unassigned)]
const CUSTOMERS: [companyName: string, email: string, contactName: string, owner: string | null][] = [
    ['宏達精機股份有限公司', 'purchasing@hongda-machinery.example', '王志明', SALES_A],
    ['昇陽自動化有限公司', 'buyer@sunrise-automation.example', '李佳蓉', SALES_A],
    ['北辰金屬工業', 'proc@beichen-metal.example', '張建宏', SALES_B],
    ['Kestrel Robotics Ltd.', 'sourcing@kestrel-robotics.example', 'Amy Walker', SALES_B],
    ['永豐包裝機械', 'order@yongfeng-packing.example', '黃美玲', null],
];

const USERS: [name: string, role: 'sales' | 'approver'][] = [
    [SALES_A, 'sales'],
    [SALES_B, 'sales'],
    ['業務主管 Approver', 'approver'],
];

// Demo users renamed since earlier seeds
const RENAMED_USERS: [from: string, to: string][] = [['業務助理 Operator', SALES_A]];

async function main(): Promise<void> {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) throw new Error('DATABASE_URL is not set');

    const client = new pg.Client({ connectionString });

    await client.connect();

    try {
        await client.query('BEGIN');

        for (const [sku, name, unit, listPrice, maxDiscountRate, moq, maxOrderQty, leadTimeDays, active] of PRODUCTS) {
            await client.query(
                `INSERT INTO products (sku, name, unit, list_price, max_discount_rate, moq, max_order_qty, lead_time_days, active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, unit = EXCLUDED.unit, list_price = EXCLUDED.list_price,
                   max_discount_rate = EXCLUDED.max_discount_rate, moq = EXCLUDED.moq, max_order_qty = EXCLUDED.max_order_qty,
                   lead_time_days = EXCLUDED.lead_time_days, active = EXCLUDED.active`,
                [sku, name, unit, listPrice, maxDiscountRate, moq, maxOrderQty, leadTimeDays, active],
            );
        }

        for (const [from, to] of RENAMED_USERS) {
            await client.query(
                'UPDATE users SET name = $2 WHERE name = $1 AND NOT EXISTS (SELECT 1 FROM users WHERE name = $2)',
                [from, to],
            );
        }

        for (const [name, role] of USERS) {
            await client.query(
                `INSERT INTO users (name, role) SELECT $1, $2::user_role
                 WHERE NOT EXISTS (SELECT 1 FROM users WHERE name = $1)`,
                [name, role],
            );
        }

        for (const [companyName, email, contactName, owner] of CUSTOMERS) {
            // Never overwrite an owner a manager has already assigned
            await client.query(
                `INSERT INTO customers (company_name, email, contact_name, owner_id)
                 VALUES ($1, $2, $3, (SELECT id FROM users WHERE name = $4))
                 ON CONFLICT (email) DO UPDATE SET
                   company_name = EXCLUDED.company_name,
                   contact_name = COALESCE(customers.contact_name, EXCLUDED.contact_name),
                   owner_id = COALESCE(customers.owner_id, EXCLUDED.owner_id)`,
                [companyName, email, contactName, owner],
            );
        }

        // Link requests that arrived before their customer existed
        await client.query(
            `UPDATE requests r SET customer_id = c.id FROM customers c
             WHERE r.customer_id IS NULL AND lower(r.extraction->'customer'->>'email') = lower(c.email)`,
        );

        await client.query('COMMIT');
        console.log(`Seeded ${PRODUCTS.length} products, ${CUSTOMERS.length} customers, ${USERS.length} demo users.`);
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        await client.end();
    }
}

main().catch((error: unknown) => {
    console.error('[seed] failed:', error);
    process.exitCode = 1;
});
