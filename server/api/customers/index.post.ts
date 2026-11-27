import { z } from 'zod/v4';
import { useDb } from '../../db/client';
import { createCustomer } from '../../services/customers';
import { requireRole } from '../../utils/auth';

const BodySchema = z.object({
    companyName: z.string().trim().min(1).max(200),
    email: z.email().max(254),
    contactName: z.string().trim().max(100).nullable().default(null),
    ownerId: z.uuid().nullable(),
});

export default defineEventHandler(async (event) => {
    const body = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const user = await requireRole(event, ['approver'], { requestId: null, action: 'create_customer' });
    const result = await createCustomer(useDb(), user.id, body);

    if (result.outcome === 'invalid_owner') throw createError({ statusCode: 400, statusMessage: 'Owner must be a sales rep' });
    if (result.outcome === 'exists') throw createError({ statusCode: 409, statusMessage: 'A customer with this email already exists' });

    setResponseStatus(event, 201);

    return result;
});
