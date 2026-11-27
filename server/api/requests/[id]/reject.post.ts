import { z } from 'zod/v4';
import { useDb } from '../../../db/client';
import { rejectRequest } from '../../../services/approval';
import { requireRole } from '../../../utils/auth';
import { requireIdParam } from '../../../utils/params';

const BodySchema = z.object({ reason: z.string().trim().min(1).max(500) });

export default defineEventHandler(async (event) => {
    const id = requireIdParam(event);
    const { reason } = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const user = await requireRole(event, ['approver'], { requestId: id, action: 'reject' });
    const result = await rejectRequest(useDb(), id, user.id, reason);

    if (result === 'not_found') throw createError({ statusCode: 404, statusMessage: 'Request not found' });
    if (result === 'conflict') throw createError({ statusCode: 409, statusMessage: 'Request can no longer be rejected' });

    return { ok: true };
});
