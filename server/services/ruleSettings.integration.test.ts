/** Rule settings against a real Postgres (TEST_DATABASE_URL, migrated + seeded). */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import {
    afterAll,
    afterEach,
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';
import * as schema from '../db/schema';
import {
    requests,
    ruleSettings,
    users,
} from '../db/schema';
import type { Database } from '../db/client';
import { applyRules } from './pipeline';
import {
    listRuleSettings,
    updateRuleSetting,
} from './ruleSettings';
import type { Extraction } from '../../shared/domain';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('rule settings (Postgres)', () => {
    let pool: pg.Pool;
    let db: Database;
    let managerId: string;

    beforeAll(async () => {
        pool = new pg.Pool({ connectionString: url, max: 10 });
        db = drizzle(pool, { schema }) as Database;
        const [manager] = await db.select().from(users).where(eq(users.role, 'approver'));

        if (!manager) throw new Error('Seed the test database first');
        managerId = manager.id;
    });

    // Settings are global: reset after each test so other suites see the defaults
    afterEach(async () => {
        await db.delete(ruleSettings);
    });

    afterAll(async () => {
        await pool.end();
    });

    it('lists every catalog rule with defaults when nothing is stored', async () => {
        const list = await listRuleSettings(db);

        expect(list.map((rule) => rule.id)).toEqual(['BR-01', 'BR-02', 'BR-03', 'BR-04', 'BR-05', 'BR-06', 'BR-07', 'BR-08']);
        expect(list.every((rule) => rule.enabled && rule.version === 0)).toBe(true);
    });

    it('refuses to change a locked rule', async () => {
        expect(await updateRuleSetting(db, managerId, 'BR-01', { enabled: false, level: 'error', expectedVersion: 0 })).toBe('locked');
    });

    it('two managers editing the same rule: only one wins', async () => {
        const results = await Promise.all([
            updateRuleSetting(db, managerId, 'BR-03', { enabled: false, level: 'error', expectedVersion: 0 }),
            updateRuleSetting(db, managerId, 'BR-03', { enabled: true, level: 'warning', expectedVersion: 0 }),
        ]);

        expect(results.sort()).toEqual(['conflict', 'updated']);

        const stale = await updateRuleSetting(db, managerId, 'BR-03', { enabled: true, level: 'error', expectedVersion: 0 });
        const fresh = await updateRuleSetting(db, managerId, 'BR-03', { enabled: true, level: 'error', expectedVersion: 1 });

        expect(stale).toBe('conflict');
        expect(fresh).toBe('updated');
    });

    it('a downgraded rule lets the request reach approval', async () => {
        const below: Extraction = {
            customer: { companyName: '宏達精機股份有限公司', contactName: null, email: 'purchasing@hongda-machinery.example' },
            items: [{ sku: 'BLT-M8-30', description: 'x', quantity: 10, requestedUnitPrice: null }],
            requestedDeliveryDate: null,
            currency: null,
            notes: null,
        };
        const create = async () => {
            const [row] = await db.insert(requests)
                .values({ sourceId: `rs-${randomUUID()}`, channel: 'webhook', rawText: 'x', status: 'extracted' })
                .returning({ id: requests.id });

            return row?.id ?? '';
        };

        expect(await applyRules(db, await create(), 'extracted', below, { type: 'system' })).toBe('needs_review');

        await updateRuleSetting(db, managerId, 'BR-03', { enabled: true, level: 'warning', expectedVersion: 0 });

        expect(await applyRules(db, await create(), 'extracted', below, { type: 'system' })).toBe('pending_approval');
    });
});
