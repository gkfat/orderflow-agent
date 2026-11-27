import {
    and,
    eq,
    sql,
    TransactionRollbackError,
} from 'drizzle-orm';
import type { Database } from '../db/client';
import {
    quotes,
    requests,
} from '../db/schema';
import { loadRuleContext } from './pipeline';
import {
    evaluateRules,
    hasErrors,
    PRICE_LIST_CURRENCY,
    priceLines,
} from './rules';
import {
    transitionInTx,
    writeAudit,
} from './requestStore';

export type Quote = typeof quotes.$inferSelect;

export type ApproveResult =
    | { outcome: 'created'; quote: Quote }
    | { outcome: 'already_approved'; quote: Quote }
    | { outcome: 'conflict'; status: string }
    | { outcome: 'rules_changed'; reason: string }
    | { outcome: 'not_found' };

async function findQuote(db: Database, requestId: string): Promise<Quote | undefined> {
    const [quote] = await db.select().from(quotes).where(eq(quotes.requestId, requestId));

    return quote;
}

/**
 * Creates the formal quote for a pending request. Idempotent:
 * - quotes.request_id is UNIQUE, so a second approval can never create a second quote;
 * - the status change is compare-and-set from pending_approval, in the same transaction.
 */
export async function approveRequest(db: Database, requestId: string, approverId: string): Promise<ApproveResult> {
    const [request] = await db.select().from(requests).where(eq(requests.id, requestId));

    if (!request) return { outcome: 'not_found' };

    if (request.status === 'approved') {
        const existing = await findQuote(db, requestId);

        if (existing) return { outcome: 'already_approved', quote: existing };
    }

    if (request.status !== 'pending_approval' || !request.extraction) {
        return { outcome: 'conflict', status: request.status };
    }

    // Master data may have changed since validation: re-check before creating a transaction
    const extraction = request.extraction;
    const context = await loadRuleContext(db, extraction);
    const violations = evaluateRules(extraction, context);

    if (hasErrors(violations)) {
        return { outcome: 'rules_changed', reason: violations.map((violation) => violation.message).join('; ') };
    }

    const lines = priceLines(extraction, context.products);
    const totalAmount = Math.round(lines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100;

    const created = await db.transaction(async (tx) => {
        const inserted = await tx.insert(quotes)
            .values({
                requestId,
                customerName: extraction.customer.companyName,
                currency: PRICE_LIST_CURRENCY,
                totalAmount,
                lines,
                approvedBy: approverId,
            })
            .onConflictDoNothing({ target: quotes.requestId })
            .returning();
        const quote = inserted[0];

        if (!quote) return null;

        const moved = await transitionInTx(tx, {
            requestId,
            from: 'pending_approval',
            to: 'approved',
            actor: { type: 'user', userId: approverId },
            action: 'approved',
            detail: { quoteId: quote.id, quoteNo: quote.quoteNo, totalAmount },
        });

        if (!moved) {
            // Status changed under us (e.g. rejected concurrently): undo the quote insert
            tx.rollback();
        }

        return quote;
    }).catch((error: unknown) => {
        if (error instanceof TransactionRollbackError) return null;
        throw error;
    });

    if (created) return { outcome: 'created', quote: created };

    // Lost a race: another approval won, or the request left pending_approval
    const existing = await findQuote(db, requestId);

    if (existing) return { outcome: 'already_approved', quote: existing };

    const [current] = await db.select({ status: requests.status }).from(requests).where(eq(requests.id, requestId));

    return { outcome: 'conflict', status: current?.status ?? 'unknown' };
}

export async function rejectRequest(
    db: Database,
    requestId: string,
    approverId: string,
    reason: string,
): Promise<'rejected' | 'conflict' | 'not_found'> {
    const [request] = await db.select({ status: requests.status }).from(requests).where(eq(requests.id, requestId));

    if (!request) return 'not_found';
    if (request.status !== 'pending_approval' && request.status !== 'needs_review') return 'conflict';

    const from = request.status;
    const moved = await db.transaction(async (tx) => transitionInTx(tx, {
        requestId,
        from,
        to: 'rejected',
        actor: { type: 'user', userId: approverId },
        action: 'rejected',
        patch: { failureReason: reason },
        detail: { reason },
    }));

    return moved ? 'rejected' : 'conflict';
}

/** Marks a stale `received` request (processing died mid-way) as failed so it can be retried. */
export async function failStaleReceived(db: Database, requestId: string, staleAfterMs: number): Promise<boolean> {
    return db.transaction(async (tx) => {
        const updated = await tx.update(requests)
            .set({ status: 'failed', failureType: 'infrastructure_failure', failureReason: 'processing did not finish', updatedAt: sql`now()` })
            .where(and(
                eq(requests.id, requestId),
                eq(requests.status, 'received'),
                sql`${requests.updatedAt} < now() - (${staleAfterMs} * interval '1 millisecond')`,
            ))
            .returning({ id: requests.id });

        if (updated.length === 0) return false;

        await writeAudit(tx, {
            requestId,
            actor: { type: 'system' },
            action: 'processing_timed_out',
            fromStatus: 'received',
            toStatus: 'failed',
            failureType: 'infrastructure_failure',
        });

        return true;
    });
}
