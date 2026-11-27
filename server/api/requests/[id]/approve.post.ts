import { useDb } from '../../../db/client';
import { approveRequest } from '../../../services/approval';
import { requireRole } from '../../../utils/auth';
import { requireIdParam } from '../../../utils/params';

export default defineEventHandler(async (event) => {
    const id = requireIdParam(event);
    const user = await requireRole(event, ['approver'], { requestId: id, action: 'approve' });
    const result = await approveRequest(useDb(), id, user.id);

    if (result.outcome === 'not_found') {
        throw createError({ statusCode: 404, statusMessage: 'Request not found' });
    }

    if (result.outcome === 'conflict') {
        throw createError({ statusCode: 409, statusMessage: `Request is ${result.status}, not pending approval` });
    }

    if (result.outcome === 'rules_changed') {
        throw createError({ statusCode: 409, statusMessage: `Business rules no longer pass: ${result.reason}` });
    }

    return result;
});
