import { z } from 'zod/v4';
import { useDb } from '../../db/client';
import { listCustomers } from '../../services/customers';
import { requireRole } from '../../utils/auth';

const QuerySchema = z.object({ filter: z.enum(['all', 'unassigned']).default('all') });

export default defineEventHandler(async (event) => {
    const { filter } = await getValidatedQuery(event, (input) => QuerySchema.parse(input));
    const user = await requireRole(event, ['sales', 'approver'], { requestId: null, action: 'list_customers' });

    return listCustomers(useDb(), user, filter);
});
