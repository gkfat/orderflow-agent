import {
    and,
    eq,
    sql,
} from 'drizzle-orm';
import type { Database } from '../db/client';
import {
    auditLogs,
    requests,
} from '../db/schema';
import { canTransition } from '../../shared/stateMachine';
import type {
    FailureType,
    RequestStatus,
} from '../../shared/domain';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type DbExecutor = Database | Transaction;

export type Actor =
    | { type: 'system' }
    | { type: 'user'; userId: string };

type RequestPatch = Partial<Pick<typeof requests.$inferInsert,
    'extraction' | 'violations' | 'failureType' | 'failureReason' | 'attempts' | 'customerId'>>;

export type TransitionInput = {
    requestId: string;
    from: RequestStatus;
    to: RequestStatus;
    actor: Actor;
    action: string;
    patch?: RequestPatch;
    failureType?: FailureType;
    detail?: Record<string, unknown>;
};

type AuditInput = {
    requestId: string | null;
    actor: Actor;
    action: string;
    fromStatus?: RequestStatus;
    toStatus?: RequestStatus;
    failureType?: FailureType;
    detail?: Record<string, unknown>;
};

export async function writeAudit(db: DbExecutor, input: AuditInput): Promise<void> {
    await db.insert(auditLogs).values({
        requestId: input.requestId,
        actorType: input.actor.type,
        actorId: input.actor.type === 'user' ? input.actor.userId : null,
        action: input.action,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        failureType: input.failureType,
        detail: input.detail,
    });
}

/**
 * Moves a request from `from` to `to` only if it is still in `from` (compare-and-set),
 * and records the change in the audit log within the same transaction.
 * Returns false when another actor changed the request first; nothing is written then.
 */
export async function transition(db: Database, input: TransitionInput): Promise<boolean> {
    if (!canTransition(input.from, input.to)) {
        throw new Error(`Illegal transition ${input.from} -> ${input.to}`);
    }

    return db.transaction(async (tx) => transitionInTx(tx, input));
}

export async function transitionInTx(tx: Transaction, input: TransitionInput): Promise<boolean> {
    if (!canTransition(input.from, input.to)) {
        throw new Error(`Illegal transition ${input.from} -> ${input.to}`);
    }

    const updated = await tx.update(requests)
        .set({
            ...input.patch,
            status: input.to,
            updatedAt: sql`now()`,
        })
        .where(and(eq(requests.id, input.requestId), eq(requests.status, input.from)))
        .returning({ id: requests.id });

    if (updated.length === 0) return false;

    await writeAudit(tx, {
        requestId: input.requestId,
        actor: input.actor,
        action: input.action,
        fromStatus: input.from,
        toStatus: input.to,
        failureType: input.failureType,
        detail: input.detail,
    });

    return true;
}
