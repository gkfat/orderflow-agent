import {
    and,
    eq,
    isNull,
    sql,
} from 'drizzle-orm';
import { z } from 'zod/v4';
import type { Database } from '../db/client';
import {
    customers,
    requests,
    users,
} from '../db/schema';
import { customerScope } from './access';
import type { AccessUser } from './access';
import { writeAudit } from './requestStore';

const num = z.coerce.number();

const CustomerRow = z.object({
    id: z.string(),
    company_name: z.string(),
    email: z.string(),
    contact_name: z.string().nullable(),
    phone: z.string().nullable(),
    notes: z.string().nullable(),
    owner_id: z.string().nullable(),
    owner_name: z.string().nullable(),
    requests: num,
    open_requests: num,
    quote_amount: num,
    last_request_at: z.union([z.null(), z.coerce.date()]),
});

export type CustomerFilter = 'all' | 'unassigned';

/** Customers visible to the user, with activity stats. Sales: own; approver: all. */
export async function listCustomers(db: Database, user: AccessUser, filter: CustomerFilter) {
    const scope = user.role === 'approver' ? sql`true` : sql`c.owner_id = ${user.id}`;
    const unassigned = filter === 'unassigned' ? sql`c.owner_id IS NULL` : sql`true`;
    const result = await db.execute(sql`
        SELECT c.id, c.company_name, c.email, c.contact_name, c.phone, c.notes, c.owner_id,
               u.name AS owner_name,
               count(r.id)::int AS requests,
               count(r.id) FILTER (WHERE r.status IN ('pending_approval', 'needs_review', 'failed'))::int AS open_requests,
               COALESCE((SELECT sum(q.total_amount) FROM quotes q JOIN requests rq ON rq.id = q.request_id WHERE rq.customer_id = c.id), 0) AS quote_amount,
               max(r.created_at) AS last_request_at
        FROM customers c
        LEFT JOIN users u ON u.id = c.owner_id
        LEFT JOIN requests r ON r.customer_id = c.id
        WHERE ${scope} AND ${unassigned}
        GROUP BY c.id, u.name
        ORDER BY c.owner_id IS NOT NULL, c.company_name
        LIMIT 500`);

    return z.array(CustomerRow).parse(result.rows).map((row) => ({
        id: row.id,
        companyName: row.company_name,
        email: row.email,
        contactName: row.contact_name,
        phone: row.phone,
        notes: row.notes,
        ownerId: row.owner_id,
        ownerName: row.owner_name,
        requests: row.requests,
        openRequests: row.open_requests,
        quoteAmount: row.quote_amount,
        lastRequestAt: row.last_request_at?.toISOString() ?? null,
    }));
}

export type ContactPatch = {
    contactName: string | null;
    phone: string | null;
    notes: string | null;
};

/** Contact details; sales only for their own customers. Returns false when out of scope. */
export async function updateContact(db: Database, user: AccessUser, customerId: string, patch: ContactPatch): Promise<boolean> {
    const scope = customerScope(user);
    const updated = await db.update(customers)
        .set({ ...patch, updatedAt: sql`now()` })
        .where(and(eq(customers.id, customerId), scope))
        .returning({ id: customers.id });

    return updated.length > 0;
}

export type AssignResult = 'assigned' | 'not_found' | 'invalid_owner' | 'conflict';

/**
 * Manager assigns (or unassigns) the responsible sales rep. Compare-and-set on the previous owner,
 * so two managers acting at once cannot silently overwrite each other.
 */
export async function assignOwner(
    db: Database,
    managerId: string,
    customerId: string,
    ownerId: string | null,
    expectedOwnerId: string | null,
): Promise<AssignResult> {
    if (ownerId !== null) {
        const [owner] = await db.select({ role: users.role }).from(users).where(eq(users.id, ownerId));

        if (owner?.role !== 'sales') return 'invalid_owner';
    }

    const [existing] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));

    if (!existing) return 'not_found';

    return db.transaction(async (tx) => {
        const updated = await tx.update(customers)
            .set({ ownerId, updatedAt: sql`now()` })
            .where(and(
                eq(customers.id, customerId),
                expectedOwnerId === null ? isNull(customers.ownerId) : eq(customers.ownerId, expectedOwnerId),
            ))
            .returning({ id: customers.id });

        if (updated.length === 0) return 'conflict';

        await writeAudit(tx, {
            requestId: null,
            actor: { type: 'user', userId: managerId },
            action: 'customer_owner_assigned',
            detail: { customerId, from: expectedOwnerId, to: ownerId },
        });

        return 'assigned';
    });
}

export type CreateCustomerInput = {
    companyName: string;
    email: string;
    contactName: string | null;
    ownerId: string | null;
};

export type CreateCustomerResult =
    | { outcome: 'created'; id: string; linkedRequests: number }
    | { outcome: 'exists'; id: string }
    | { outcome: 'invalid_owner' };

/** Manager creates a customer (e.g. from a new sender) and links that sender's earlier requests. */
export async function createCustomer(db: Database, managerId: string, input: CreateCustomerInput): Promise<CreateCustomerResult> {
    if (input.ownerId !== null) {
        const [owner] = await db.select({ role: users.role }).from(users).where(eq(users.id, input.ownerId));

        if (owner?.role !== 'sales') return { outcome: 'invalid_owner' };
    }

    const email = input.email.toLowerCase();

    return db.transaction(async (tx) => {
        // email is UNIQUE: a concurrent create for the same sender cannot produce a second record
        const inserted = await tx.insert(customers)
            .values({ ...input, email })
            .onConflictDoNothing({ target: customers.email })
            .returning({ id: customers.id });
        const created = inserted[0];

        if (!created) {
            const [existing] = await tx.select({ id: customers.id }).from(customers).where(eq(sql`lower(${customers.email})`, email));

            return { outcome: 'exists', id: existing?.id ?? '' } as const;
        }

        const linked = await tx.update(requests)
            .set({ customerId: created.id })
            .where(and(isNull(requests.customerId), eq(sql`lower(${requests.extraction}->'customer'->>'email')`, email)))
            .returning({ id: requests.id });

        await writeAudit(tx, {
            requestId: null,
            actor: { type: 'user', userId: managerId },
            action: 'customer_created',
            detail: { customerId: created.id, ownerId: input.ownerId, linkedRequests: linked.length },
        });

        return { outcome: 'created', id: created.id, linkedRequests: linked.length } as const;
    });
}
