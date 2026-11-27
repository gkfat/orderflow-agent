import {
    asc,
    eq,
    inArray,
} from 'drizzle-orm';
import { useDb } from '../../../db/client';
import {
    auditLogs,
    customers,
    products,
    quotes,
    requests,
    users,
} from '../../../db/schema';
import { requireReadableRequest } from '../../../utils/auth';
import { requireIdParam } from '../../../utils/params';

export default defineEventHandler(async (event) => {
    const id = requireIdParam(event);

    await requireReadableRequest(event, id);

    const db = useDb();
    const [request] = await db.select().from(requests).where(eq(requests.id, id));

    if (!request) throw createError({ statusCode: 404, statusMessage: 'Request not found' });

    const skus = request.extraction?.items.flatMap((item) => (item.sku === null ? [] : [item.sku])) ?? [];
    const [history, quote, productRows, customerRows] = await Promise.all([
        db.select({
            id: auditLogs.id,
            action: auditLogs.action,
            actorType: auditLogs.actorType,
            actorName: users.name,
            actorRole: users.role,
            fromStatus: auditLogs.fromStatus,
            toStatus: auditLogs.toStatus,
            failureType: auditLogs.failureType,
            detail: auditLogs.detail,
            createdAt: auditLogs.createdAt,
        })
            .from(auditLogs)
            .leftJoin(users, eq(auditLogs.actorId, users.id))
            .where(eq(auditLogs.requestId, id))
            .orderBy(asc(auditLogs.id)),
        db.select().from(quotes).where(eq(quotes.requestId, id)),
        skus.length === 0 ? Promise.resolve([]) : db.select().from(products).where(inArray(products.sku, skus)),
        request.customerId === null
            ? Promise.resolve([])
            : db.select({ id: customers.id, companyName: customers.companyName, ownerName: users.name })
                .from(customers)
                .leftJoin(users, eq(users.id, customers.ownerId))
                .where(eq(customers.id, request.customerId)),
    ]);

    return { request, history, quote: quote[0] ?? null, products: productRows, customer: customerRows[0] ?? null };
});
