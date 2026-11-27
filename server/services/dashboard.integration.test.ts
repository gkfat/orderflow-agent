/** Runs the dashboard aggregates against a real Postgres (TEST_DATABASE_URL); skipped otherwise. */
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import {
    afterAll,
    describe,
    expect,
    it,
} from 'vitest';
import * as schema from '../db/schema';
import type { Database } from '../db/client';
import {
    DASHBOARD_RANGES,
    getDashboard,
} from './dashboard';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('dashboard aggregates (Postgres)', () => {
    const pool = new pg.Pool({ connectionString: url });
    const db = drizzle(pool, { schema }) as Database;

    afterAll(async () => {
        await pool.end();
    });

    it.each(DASHBOARD_RANGES)('returns consistent numbers for %i days', async (days) => {
        const dashboard = await getDashboard(db, days, { id: '00000000-0000-0000-0000-000000000000', role: 'approver' });
        const statusSum = dashboard.statuses.reduce((sum, row) => sum + row.total, 0);
        const dailySum = dashboard.daily.reduce((sum, row) => sum + row.total, 0);

        expect(dashboard.daily).toHaveLength(days);
        expect(statusSum).toBe(dashboard.summary.total);
        expect(dailySum).toBe(dashboard.summary.total);
        expect(dashboard.flow.straightThrough).toBeLessThanOrEqual(dashboard.summary.processed);
        expect(dashboard.quotes.amount).toBeGreaterThanOrEqual(0);
    });
});
