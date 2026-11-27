import {
    and,
    eq,
    inArray,
    sql,
} from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import type { Database } from '../db/client';
import {
    customers,
    requests,
} from '../db/schema';
import type { UserRole } from '../../shared/domain';

export type AccessUser = {
    id: string;
    role: UserRole;
};

/**
 * Which requests a user may see (server-side, every list/detail/count/dashboard query goes through here):
 * - approver: all requests, including ones whose customer is unknown or unassigned
 * - sales: only requests of customers they own
 * Returns undefined for "no restriction".
 */
export function requestScope(user: AccessUser): SQL | undefined {
    if (user.role === 'approver') return undefined;

    return inArray(
        requests.customerId,
        sql`(SELECT ${customers.id} FROM ${customers} WHERE ${customers.ownerId} = ${user.id})`,
    );
}

/** Same rule as requestScope, for raw SQL where the requests table is aliased as `r`. */
export function rawRequestScope(user: AccessUser | null): SQL {
    if (user === null || user.role === 'approver') return sql`true`;

    return sql`r.customer_id IN (SELECT c.id FROM customers c WHERE c.owner_id = ${user.id})`;
}

export async function canAccessRequest(db: Database, user: AccessUser, requestId: string): Promise<boolean> {
    const scope = requestScope(user);
    const [row] = await db.select({ id: requests.id })
        .from(requests)
        .where(scope ? and(eq(requests.id, requestId), scope) : eq(requests.id, requestId));

    return row !== undefined;
}

/** Sales may manage only their own customers; approvers manage all. */
export function customerScope(user: AccessUser): SQL | undefined {
    if (user.role === 'approver') return undefined;

    return eq(customers.ownerId, user.id);
}
