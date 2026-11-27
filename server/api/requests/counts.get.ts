import { sql } from 'drizzle-orm';
import { useDb } from '../../db/client';
import { requests } from '../../db/schema';
import { requestScope } from '../../services/access';
import { requireUser } from '../../utils/auth';
import { REQUEST_STATUSES } from '../../../shared/domain';
import type { RequestStatus } from '../../../shared/domain';

/** Request count per status, for navigation badges and list tabs. */
export default defineEventHandler(async (event) => {
    const user = await requireUser(event);
    const result = await useDb()
        .select({ status: requests.status, total: sql<number>`count(*)::int` })
        .from(requests)
        .where(requestScope(user))
        .groupBy(requests.status);

    return Object.fromEntries(REQUEST_STATUSES.map((status) => [
        status,
        result.find((row) => row.status === status)?.total ?? 0,
    ])) as Record<RequestStatus, number>;
});
