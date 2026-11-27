import { z } from 'zod/v4';
import { useDb } from '../db/client';
import {
    DASHBOARD_RANGES,
    getDashboard,
} from '../services/dashboard';
import { requireRole } from '../utils/auth';

const QuerySchema = z.object({
    days: z.coerce.number().pipe(z.union(DASHBOARD_RANGES.map((value) => z.literal(value)))).default(30),
});

export default defineEventHandler(async (event) => {
    const { days } = await getValidatedQuery(event, (input) => QuerySchema.parse(input));

    const user = await requireRole(event, ['sales', 'approver'], { requestId: null, action: 'view_dashboard' });

    return getDashboard(useDb(), days, user);
});
