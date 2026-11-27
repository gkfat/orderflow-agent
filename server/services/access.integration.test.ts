/** Ownership & visibility rules against a real Postgres (TEST_DATABASE_URL, migrated + seeded). */
import { randomUUID } from 'node:crypto';
import {
    eq,
    inArray,
} from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import {
    afterAll,
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';
import * as schema from '../db/schema';
import {
    customers,
    requests,
    users,
} from '../db/schema';
import type { Database } from '../db/client';
import {
    canAccessRequest,
    requestScope,
} from './access';
import type { AccessUser } from './access';
import {
    assignOwner,
    createCustomer,
    listCustomers,
    updateContact,
} from './customers';
import { getDashboard } from './dashboard';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('customer ownership & request visibility (Postgres)', () => {
    let pool: pg.Pool;
    let db: Database;
    let salesA: AccessUser;
    let salesB: AccessUser;
    let approver: AccessUser;

    beforeAll(async () => {
        pool = new pg.Pool({ connectionString: url, max: 10 });
        db = drizzle(pool, { schema }) as Database;
        const all = await db.select().from(users);
        const find = (name: string) => {
            const user = all.find((row) => row.name === name);

            if (!user) throw new Error(`Seed user ${name} missing`);

            return { id: user.id, role: user.role };
        };

        salesA = find('業務 陳怡君');
        salesB = find('業務 林志豪');
        approver = find('業務主管 Approver');
    });

    afterAll(async () => {
        await pool.end();
    });

    async function createOwnedCustomer(owner: AccessUser | null): Promise<string> {
        const [row] = await db.insert(customers)
            .values({ companyName: `測試客戶 ${randomUUID().slice(0, 6)}`, email: `${randomUUID()}@test.example`, ownerId: owner?.id ?? null })
            .returning({ id: customers.id });

        if (!row) throw new Error('insert failed');

        return row.id;
    }

    async function createRequestFor(customerId: string | null): Promise<string> {
        const [row] = await db.insert(requests)
            .values({ sourceId: `acl-${randomUUID()}`, channel: 'webhook', rawText: 'x', status: 'pending_approval', customerId })
            .returning({ id: requests.id });

        if (!row) throw new Error('insert failed');

        return row.id;
    }

    it('sales see only requests of their own customers; approver sees all', async () => {
        const mine = await createRequestFor(await createOwnedCustomer(salesA));
        const others = await createRequestFor(await createOwnedCustomer(salesB));
        const unassigned = await createRequestFor(await createOwnedCustomer(null));
        const unknownSender = await createRequestFor(null);
        const ids = [mine, others, unassigned, unknownSender];

        async function visible(user: AccessUser): Promise<string[]> {
            const scope = requestScope(user);
            const rows = await db.select({ id: requests.id }).from(requests)
                .where(scope ? (inArray(requests.id, ids) && scope) : inArray(requests.id, ids));

            return rows.map((row) => row.id).filter((id) => ids.includes(id));
        }

        expect(await canAccessRequest(db, salesA, mine)).toBe(true);
        expect(await canAccessRequest(db, salesA, others)).toBe(false);
        expect(await canAccessRequest(db, salesA, unassigned)).toBe(false);
        expect(await canAccessRequest(db, salesA, unknownSender)).toBe(false);

        for (const id of ids) {
            expect(await canAccessRequest(db, approver, id)).toBe(true);
        }

        expect((await visible(approver)).sort()).toEqual([...ids].sort());
    });

    it('sales cannot edit another rep\'s customer', async () => {
        const othersCustomer = await createOwnedCustomer(salesB);
        const patch = { contactName: '竄改', phone: null, notes: null };

        expect(await updateContact(db, salesA, othersCustomer, patch)).toBe(false);
        expect(await updateContact(db, salesB, othersCustomer, patch)).toBe(true);
    });

    it('lists only own customers for sales', async () => {
        const list = await listCustomers(db, salesA, 'all');

        expect(list.length).toBeGreaterThan(0);
        expect(list.every((customer) => customer.ownerId === salesA.id)).toBe(true);
    });

    it('assignment is compare-and-set: concurrent managers cannot both win', async () => {
        const customerId = await createOwnedCustomer(null);
        const results = await Promise.all([
            assignOwner(db, approver.id, customerId, salesA.id, null),
            assignOwner(db, approver.id, customerId, salesB.id, null),
        ]);

        expect(results.sort()).toEqual(['assigned', 'conflict']);

        const [row] = await db.select({ ownerId: customers.ownerId }).from(customers).where(eq(customers.id, customerId));

        expect([salesA.id, salesB.id]).toContain(row?.ownerId);
    });

    it('rejects assigning a non-sales user as owner', async () => {
        const customerId = await createOwnedCustomer(null);

        expect(await assignOwner(db, approver.id, customerId, approver.id, null)).toBe('invalid_owner');
    });

    it('creating a customer links that sender\'s earlier requests and blocks duplicates', async () => {
        const email = `${randomUUID()}@new.example`;
        const [request] = await db.insert(requests).values({
            sourceId: `acl-${randomUUID()}`,
            channel: 'webhook',
            rawText: 'x',
            status: 'needs_review',
            extraction: {
                customer: { companyName: '新客戶', contactName: null, email: email.toUpperCase() },
                items: [{ sku: null, description: 'x', quantity: 1, requestedUnitPrice: null }],
                requestedDeliveryDate: null,
                currency: null,
                notes: null,
            },
        }).returning({ id: requests.id });
        const created = await createCustomer(db, approver.id, { companyName: '新客戶', email, contactName: null, ownerId: salesA.id });
        const duplicate = await createCustomer(db, approver.id, { companyName: '新客戶', email, contactName: null, ownerId: salesB.id });

        expect(created.outcome).toBe('created');
        expect(created.outcome === 'created' && created.linkedRequests).toBe(1);
        expect(duplicate.outcome).toBe('exists');
        expect(await canAccessRequest(db, salesA, request?.id ?? '')).toBe(true);
        expect(await canAccessRequest(db, salesB, request?.id ?? '')).toBe(false);
    });

    it('sales dashboard counts only own customers; approver sees everything', async () => {
        const forSales = await getDashboard(db, 30, salesA);
        const forApprover = await getDashboard(db, 30, approver);

        expect(forSales.privacy).toBe('own_customers');
        expect(forApprover.privacy).toBe('all');
        expect(forSales.summary.total).toBeLessThan(forApprover.summary.total);
    });
});
