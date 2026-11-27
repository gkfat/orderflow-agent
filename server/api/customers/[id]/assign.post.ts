import { z } from 'zod/v4';
import { useDb } from '../../../db/client';
import { assignOwner } from '../../../services/customers';
import { requireRole } from '../../../utils/auth';
import { requireIdParam } from '../../../utils/params';

const BodySchema = z.object({
    ownerId: z.uuid().nullable(),
    // The owner the manager saw; the change is rejected if someone reassigned it meanwhile
    expectedOwnerId: z.uuid().nullable(),
});

export default defineEventHandler(async (event) => {
    const id = requireIdParam(event);
    const body = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const user = await requireRole(event, ['approver'], { requestId: null, action: 'assign_customer' });
    const result = await assignOwner(useDb(), user.id, id, body.ownerId, body.expectedOwnerId);

    if (result === 'not_found') throw createError({ statusCode: 404, statusMessage: 'Customer not found' });
    if (result === 'invalid_owner') throw createError({ statusCode: 400, statusMessage: 'Owner must be a sales rep' });
    if (result === 'conflict') throw createError({ statusCode: 409, statusMessage: 'Owner was changed by someone else; reload and try again' });

    return { ok: true };
});
