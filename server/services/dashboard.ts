import { sql } from 'drizzle-orm';
import { z } from 'zod/v4';
import type { Database } from '../db/client';
import { rawRequestScope } from './access';
import type { DbExecutor } from './requestStore';
import type { AccessUser } from './access';
import {
    FAILURE_TYPES,
    REQUEST_STATUSES,
} from '../../shared/domain';

export const DASHBOARD_RANGES = [7, 30, 90] as const;
export type DashboardRange = typeof DASHBOARD_RANGES[number];

const TZ = 'Asia/Taipei';
const BACKLOG_STATUSES = ['pending_approval', 'needs_review', 'failed'] as const;
const OLDEST_BACKLOG_LIMIT = 8;
const TOP_CUSTOMERS_LIMIT = 5;

// pg returns bigint / numeric / aggregates as strings: coerce and validate every row at runtime
const num = z.coerce.number();
const nullableNum = z.union([z.null(), z.coerce.number()]);

const SummaryRow = z.object({
    total: num, processed: num, approved: num, rejected: num,
});
const StatusRow = z.object({ status: z.enum(REQUEST_STATUSES), total: num });
const DailyRow = z.object({ day: z.string(), total: num });
const FlowRow = z.object({
    straight_through: num, entered_review: num, corrected: num,
});
const FailureRow = z.object({ failure_type: z.enum(FAILURE_TYPES), requests: num, events: num });
const RuleRow = z.object({ rule_id: z.string(), level: z.enum(['error', 'warning']), requests: num });
const DurationRow = z.object({
    intake_p50: nullableNum, intake_n: num, decision_p50: nullableNum, decision_n: num,
});
const QuoteRow = z.object({ quotes: num, amount: num });
const CustomerRow = z.object({ customer: z.string(), quotes: num, amount: num });
const LlmRow = z.object({
    calls: num, failed: num, input_tokens: num, output_tokens: num, avg_latency_ms: nullableNum,
});
const BacklogCountRow = z.object({ status: z.enum(BACKLOG_STATUSES), total: num });
const BacklogItemRow = z.object({
    id: z.string(),
    status: z.enum(BACKLOG_STATUSES),
    customer: z.string().nullable(),
    waiting_seconds: num,
});

async function rows<T>(db: DbExecutor, query: ReturnType<typeof sql>, schema: z.ZodType<T>): Promise<T[]> {
    const result = await db.execute(query);

    return z.array(schema).parse(result.rows);
}

async function one<T>(db: DbExecutor, query: ReturnType<typeof sql>, schema: z.ZodType<T>): Promise<T> {
    const [row] = await rows(db, query, schema);

    if (!row) throw new Error('Aggregate query returned no row');

    return row;
}

/** Current work queue; independent of the date range. */
async function getBacklog(db: DbExecutor, access: ReturnType<typeof sql>) {
    const [counts, oldest] = await Promise.all([
        rows(db, sql`
            SELECT r.status, count(*)::int AS total
            FROM requests r
            WHERE r.status IN ('pending_approval', 'needs_review', 'failed') AND ${access}
            GROUP BY r.status`, BacklogCountRow),
        rows(db, sql`
            SELECT r.id, r.status, r.extraction->'customer'->>'companyName' AS customer,
                   extract(epoch FROM now() - r.updated_at) AS waiting_seconds
            FROM requests r
            WHERE r.status IN ('pending_approval', 'needs_review', 'failed') AND ${access}
            ORDER BY r.updated_at ASC
            LIMIT ${OLDEST_BACKLOG_LIMIT}`, BacklogItemRow),
    ]);
    const byStatus = Object.fromEntries(BACKLOG_STATUSES.map((status) => [
        status,
        counts.find((row) => row.status === status)?.total ?? 0,
    ])) as Record<typeof BACKLOG_STATUSES[number], number>;

    return {
        counts: byStatus,
        oldest: oldest.map((row) => ({
            id: row.id, status: row.status, customer: row.customer, waitingSeconds: Math.round(row.waiting_seconds),
        })),
    };
}

export type DashboardPrivacy = 'all' | 'own_customers';

/** Approver: everything. Sales: only their own customers. */
export async function getDashboard(db: Database, days: DashboardRange, user: AccessUser) {
    // One snapshot for every aggregate, so totals, breakdowns and the backlog always agree
    return db.transaction(
        (tx) => buildDashboard(tx, days, user),
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
}

async function buildDashboard(db: DbExecutor, days: DashboardRange, user: AccessUser) {
    const privacy: DashboardPrivacy = user.role === 'approver' ? 'all' : 'own_customers';
    const access = rawRequestScope(user);
    // Start of the first day in the business time zone, as an absolute timestamp
    const sinceQuery = sql`SELECT ((date_trunc('day', now() AT TIME ZONE ${TZ}) - make_interval(days => ${days - 1}::int)) AT TIME ZONE ${TZ}) AS since`;
    const { since } = await one(db, sinceQuery, z.object({ since: z.coerce.date() }));
    const scope = sql`r.created_at >= ${since.toISOString()}::timestamptz AND ${access}`;

    const [
        summary,
        statuses,
        daily,
        flow,
        failures,
        rules,
        durations,
        quoteTotals,
        customers,
        llm,
        backlog,
    ] = await Promise.all([
        one(db, sql`
            SELECT count(*)::int AS total,
                   count(*) FILTER (WHERE r.status <> 'received')::int AS processed,
                   count(*) FILTER (WHERE r.status = 'approved')::int AS approved,
                   count(*) FILTER (WHERE r.status = 'rejected')::int AS rejected
            FROM requests r WHERE ${scope}`, SummaryRow),
        rows(db, sql`
            SELECT r.status, count(*)::int AS total
            FROM requests r WHERE ${scope}
            GROUP BY r.status`, StatusRow),
        rows(db, sql`
            SELECT to_char(d, 'YYYY-MM-DD') AS day, count(r.id)::int AS total
            FROM generate_series(
                date_trunc('day', ${since.toISOString()}::timestamptz AT TIME ZONE ${TZ}),
                date_trunc('day', now() AT TIME ZONE ${TZ}),
                interval '1 day') AS d
            LEFT JOIN requests r ON date_trunc('day', r.created_at AT TIME ZONE ${TZ}) = d AND ${access}
            GROUP BY d ORDER BY d`, DailyRow),
        one(db, sql`
            SELECT count(*) FILTER (WHERE reached AND NOT reviewed)::int AS straight_through,
                   count(*) FILTER (WHERE reviewed)::int AS entered_review,
                   count(*) FILTER (WHERE corrected)::int AS corrected
            FROM (
                SELECT r.id,
                       bool_or(l.action = 'approval_item_created') AS reached,
                       bool_or(l.to_status = 'needs_review') AS reviewed,
                       bool_or(l.action = 'human_corrected') AS corrected
                FROM requests r JOIN audit_logs l ON l.request_id = r.id
                WHERE ${scope}
                GROUP BY r.id
            ) AS per_request`, FlowRow),
        rows(db, sql`
            SELECT l.failure_type, count(DISTINCT l.request_id)::int AS requests, count(*)::int AS events
            FROM audit_logs l JOIN requests r ON r.id = l.request_id
            WHERE ${scope} AND l.failure_type IS NOT NULL
            GROUP BY l.failure_type
            ORDER BY requests DESC`, FailureRow),
        rows(db, sql`
            SELECT v->>'ruleId' AS rule_id, v->>'level' AS level, count(DISTINCT l.request_id)::int AS requests
            FROM audit_logs l
            JOIN requests r ON r.id = l.request_id
            CROSS JOIN LATERAL jsonb_array_elements(
                CASE
                    WHEN jsonb_typeof(l.detail->'violations') = 'array' THEN l.detail->'violations'
                    WHEN jsonb_typeof(l.detail->'warnings') = 'array' THEN l.detail->'warnings'
                    ELSE '[]'::jsonb
                END) AS v
            WHERE ${scope} AND l.action IN ('rules_failed', 'rules_passed')
            GROUP BY 1, 2
            ORDER BY requests DESC, rule_id`, RuleRow),
        one(db, sql`
            WITH t AS (
                SELECT l.request_id,
                       min(l.created_at) FILTER (WHERE l.action = 'received') AS received_at,
                       min(l.created_at) FILTER (WHERE l.action = 'approval_item_created') AS queued_at,
                       min(l.created_at) FILTER (WHERE l.action IN ('approved', 'rejected') AND l.from_status = 'pending_approval') AS decided_at
                FROM audit_logs l JOIN requests r ON r.id = l.request_id
                WHERE ${scope}
                GROUP BY l.request_id
            )
            SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM queued_at - received_at))
                       FILTER (WHERE received_at IS NOT NULL AND queued_at IS NOT NULL) AS intake_p50,
                   count(*) FILTER (WHERE received_at IS NOT NULL AND queued_at IS NOT NULL)::int AS intake_n,
                   percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM decided_at - queued_at))
                       FILTER (WHERE queued_at IS NOT NULL AND decided_at IS NOT NULL) AS decision_p50,
                   count(*) FILTER (WHERE queued_at IS NOT NULL AND decided_at IS NOT NULL)::int AS decision_n
            FROM t`, DurationRow),
        one(db, sql`
            SELECT count(*)::int AS quotes, COALESCE(sum(q.total_amount), 0) AS amount
            FROM quotes q JOIN requests r ON r.id = q.request_id
            WHERE ${scope}`, QuoteRow),
        rows(db, sql`
            SELECT q.customer_name AS customer, count(*)::int AS quotes, sum(q.total_amount) AS amount
            FROM quotes q JOIN requests r ON r.id = q.request_id
            WHERE ${scope}
            GROUP BY q.customer_name
            ORDER BY amount DESC
            LIMIT ${TOP_CUSTOMERS_LIMIT}`, CustomerRow),
        one(db, sql`
            SELECT count(*)::int AS calls,
                   count(*) FILTER (WHERE l.action = 'llm_extract_failed')::int AS failed,
                   COALESCE(sum((l.detail->'usage'->>'inputTokens')::int), 0)::int AS input_tokens,
                   COALESCE(sum((l.detail->'usage'->>'outputTokens')::int), 0)::int AS output_tokens,
                   avg((l.detail->'usage'->>'latencyMs')::int) FILTER (WHERE l.action = 'llm_extracted') AS avg_latency_ms
            FROM audit_logs l JOIN requests r ON r.id = l.request_id
            WHERE ${scope} AND l.action IN ('llm_extracted', 'llm_extract_failed')`, LlmRow),
        getBacklog(db, access),
    ]);

    return {
        privacy,
        range: { days, since: since.toISOString() },
        summary,
        statuses: REQUEST_STATUSES.map((status) => ({
            status,
            total: statuses.find((row) => row.status === status)?.total ?? 0,
        })),
        daily,
        flow: {
            straightThrough: flow.straight_through,
            enteredReview: flow.entered_review,
            corrected: flow.corrected,
        },
        failures: failures.map((row) => ({ failureType: row.failure_type, requests: row.requests, events: row.events })),
        rules: rules.map((row) => ({ ruleId: row.rule_id, level: row.level, requests: row.requests })),
        durations: {
            intakeMedianSeconds: durations.intake_p50,
            intakeSamples: durations.intake_n,
            decisionMedianSeconds: durations.decision_p50,
            decisionSamples: durations.decision_n,
        },
        quotes: { count: quoteTotals.quotes, amount: quoteTotals.amount, topCustomers: customers },
        llm: {
            calls: llm.calls,
            failed: llm.failed,
            inputTokens: llm.input_tokens,
            outputTokens: llm.output_tokens,
            avgLatencyMs: llm.avg_latency_ms,
        },
        backlog,
    };
}

export type Dashboard = Awaited<ReturnType<typeof buildDashboard>>;
