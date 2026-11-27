import {
    and,
    desc,
    eq,
} from 'drizzle-orm';
import { z } from 'zod/v4';
import { useDb } from '../../db/client';
import { requests } from '../../db/schema';
import { requestScope } from '../../services/access';
import { requireUser } from '../../utils/auth';
import { REQUEST_STATUSES } from '../../../shared/domain';

const QuerySchema = z.object({
    status: z.enum(REQUEST_STATUSES).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
});

export default defineEventHandler(async (event) => {
    const query = await getValidatedQuery(event, (input) => QuerySchema.parse(input));
    const user = await requireUser(event);

    return useDb()
        .select({
            id: requests.id,
            sourceId: requests.sourceId,
            channel: requests.channel,
            status: requests.status,
            extraction: requests.extraction,
            failureType: requests.failureType,
            createdAt: requests.createdAt,
            updatedAt: requests.updatedAt,
        })
        .from(requests)
        .where(and(query.status ? eq(requests.status, query.status) : undefined, requestScope(user)))
        .orderBy(desc(requests.createdAt))
        .limit(query.limit);
});
