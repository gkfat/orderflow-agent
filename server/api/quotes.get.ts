import {
    desc,
    eq,
    sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod/v4';
import { useDb } from '../db/client';
import {
    customers,
    quotes,
    requests,
    users,
} from '../db/schema';
import { requestScope } from '../services/access';
import { requireRole } from '../utils/auth';

const QuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(200).default(100) });

/** Formal quotes (orders) created by approval, limited to what the user may see. */
export default defineEventHandler(async (event) => {
    const { limit } = await getValidatedQuery(event, (input) => QuerySchema.parse(input));
    const user = await requireRole(event, ['sales', 'approver'], { requestId: null, action: 'list_quotes' });
    const owner = alias(users, 'owner');

    return useDb()
        .select({
            id: quotes.id,
            quoteNo: quotes.quoteNo,
            requestId: quotes.requestId,
            customerName: quotes.customerName,
            currency: quotes.currency,
            totalAmount: quotes.totalAmount,
            itemCount: sql<number>`jsonb_array_length(${quotes.lines})::int`,
            approvedBy: users.name,
            ownerName: owner.name,
            createdAt: quotes.createdAt,
        })
        .from(quotes)
        .innerJoin(requests, eq(requests.id, quotes.requestId))
        .innerJoin(users, eq(users.id, quotes.approvedBy))
        .leftJoin(customers, eq(customers.id, requests.customerId))
        .leftJoin(owner, eq(owner.id, customers.ownerId))
        .where(requestScope(user))
        .orderBy(desc(quotes.createdAt))
        .limit(limit);
});
