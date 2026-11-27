/**
 * Integration tests against a real Postgres (TEST_DATABASE_URL, migrated and seeded).
 * Skipped when TEST_DATABASE_URL is not set.
 */
import { randomUUID } from 'node:crypto';
import {
    and,
    count,
    eq,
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
    auditLogs,
    quotes,
    requests,
    users,
} from '../db/schema';
import type { Database } from '../db/client';
import {
    approveRequest,
    rejectRequest,
} from './approval';
import { applyRules } from './pipeline';
import { transition } from './requestStore';
import type { Extraction } from '../../shared/domain';

const url = process.env.TEST_DATABASE_URL;

const validExtraction: Extraction = {
    customer: { companyName: '宏達精機股份有限公司', contactName: '王先生', email: 'purchasing@hongda-machinery.example' },
    items: [{ sku: 'BLT-M8-30', description: 'M8x30 螺栓', quantity: 1000, requestedUnitPrice: null }],
    requestedDeliveryDate: null,
    currency: 'TWD',
    notes: null,
};

describe.skipIf(!url)('approval & idempotency (Postgres)', () => {
    let pool: pg.Pool;
    let db: Database;
    let approverId: string;

    beforeAll(async () => {
        pool = new pg.Pool({ connectionString: url, max: 10 });
        db = drizzle(pool, { schema });
        const [approver] = await db.select().from(users).where(eq(users.role, 'approver'));

        if (!approver) throw new Error('Seed the test database first (no approver user)');
        approverId = approver.id;
    });

    afterAll(async () => {
        await pool.end();
    });

    async function createRequest(status: typeof requests.$inferInsert['status'], extraction: Extraction | null = validExtraction): Promise<string> {
        const [row] = await db.insert(requests)
            .values({ sourceId: `test-${randomUUID()}`, channel: 'webhook', rawText: 'test', status, extraction })
            .returning({ id: requests.id });

        if (!row) throw new Error('insert failed');

        return row.id;
    }

    async function quoteCount(requestId: string): Promise<number> {
        const [row] = await db.select({ total: count() }).from(quotes).where(eq(quotes.requestId, requestId));

        return row?.total ?? 0;
    }

    it('rejects a second request with the same source ID (DB unique constraint)', async () => {
        const sourceId = `dup-${randomUUID()}`;

        await db.insert(requests).values({ sourceId, channel: 'webhook', rawText: 'a' });

        const second = await db.insert(requests)
            .values({ sourceId, channel: 'webhook', rawText: 'b' })
            .onConflictDoNothing({ target: requests.sourceId })
            .returning();

        expect(second).toHaveLength(0);
    });

    it('creates exactly one quote when the same request is approved concurrently', async () => {
        const requestId = await createRequest('pending_approval');
        const results = await Promise.all(Array.from({ length: 5 }, () => approveRequest(db, requestId, approverId)));
        const outcomes = results.map((result) => result.outcome).sort();

        expect(outcomes.filter((outcome) => outcome === 'created')).toHaveLength(1);
        expect(outcomes.filter((outcome) => outcome === 'already_approved')).toHaveLength(4);
        expect(await quoteCount(requestId)).toBe(1);

        const [approvedLogs] = await db.select({ total: count() }).from(auditLogs)
            .where(and(eq(auditLogs.requestId, requestId), eq(auditLogs.action, 'approved')));

        expect(approvedLogs?.total).toBe(1);
    });

    it('returns the existing quote when an approved request is approved again', async () => {
        const requestId = await createRequest('pending_approval');
        const first = await approveRequest(db, requestId, approverId);
        const second = await approveRequest(db, requestId, approverId);

        expect(first.outcome).toBe('created');
        expect(second.outcome).toBe('already_approved');
        expect(first.outcome === 'created' && second.outcome === 'already_approved' && first.quote.id === second.quote.id).toBe(true);
    });

    it('prices the quote from master data (1000 × list price 2.5)', async () => {
        const requestId = await createRequest('pending_approval');
        const result = await approveRequest(db, requestId, approverId);

        expect(result.outcome === 'created' && result.quote.totalAmount).toBe(2500);
    });

    it('never ends up both approved and rejected under a race', async () => {
        const requestId = await createRequest('pending_approval');
        const [approved, rejected] = await Promise.all([
            approveRequest(db, requestId, approverId),
            rejectRequest(db, requestId, approverId, 'race test'),
        ]);
        const [row] = await db.select({ status: requests.status }).from(requests).where(eq(requests.id, requestId));
        const quotesCreated = await quoteCount(requestId);

        if (row?.status === 'approved') {
            expect(approved.outcome).toBe('created');
            expect(rejected).toBe('conflict');
            expect(quotesCreated).toBe(1);
        } else {
            expect(row?.status).toBe('rejected');
            expect(rejected).toBe('rejected');
            expect(quotesCreated).toBe(0);
        }
    });

    it('refuses approval of a request that is not pending', async () => {
        const requestId = await createRequest('needs_review');

        expect((await approveRequest(db, requestId, approverId)).outcome).toBe('conflict');
        expect(await quoteCount(requestId)).toBe(0);
    });

    it('re-checks rules at approval time (product discontinued after validation)', async () => {
        const requestId = await createRequest('pending_approval', {
            ...validExtraction,
            items: [{ sku: 'BLT-M8-30-OLD', description: 'old', quantity: 1000, requestedUnitPrice: null }],
        });

        expect((await approveRequest(db, requestId, approverId)).outcome).toBe('rules_changed');
        expect(await quoteCount(requestId)).toBe(0);
    });

    it('compare-and-set transition does nothing when the status already moved', async () => {
        const requestId = await createRequest('approved');
        const moved = await transition(db, {
            requestId, from: 'pending_approval', to: 'rejected', actor: { type: 'system' }, action: 'test',
        });

        expect(moved).toBe(false);
    });

    it('routes rule errors to needs_review and a corrected extraction to pending_approval', async () => {
        const requestId = await createRequest('extracted');
        const bad = { ...validExtraction, items: [{ sku: 'NOPE', description: 'x', quantity: 1, requestedUnitPrice: null }] };

        expect(await applyRules(db, requestId, 'extracted', bad, { type: 'system' })).toBe('needs_review');
        expect(await applyRules(db, requestId, 'needs_review', validExtraction, { type: 'system' })).toBe('pending_approval');
    });
});
