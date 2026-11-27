import { eq } from 'drizzle-orm';
import { useDb } from '../../../db/client';
import { requests } from '../../../db/schema';
import { failStaleReceived } from '../../../services/approval';
import { processRequest } from '../../../services/pipeline';
import { transition } from '../../../services/requestStore';
import { requireRequestAction } from '../../../utils/auth';
import { requireIdParam } from '../../../utils/params';

// Longer than the worst case of one extraction (timeout × (retries + 1))
const STALE_RECEIVED_MS = 5 * 60 * 1000;

export default defineEventHandler(async (event) => {
    const id = requireIdParam(event);
    const user = await requireRequestAction(event, id, ['sales', 'approver'], 'retry');
    const db = useDb();
    const config = useRuntimeConfig(event);

    await failStaleReceived(db, id, STALE_RECEIVED_MS);

    const [request] = await db.select({ status: requests.status }).from(requests).where(eq(requests.id, id));

    if (!request) throw createError({ statusCode: 404, statusMessage: 'Request not found' });

    const requeued = request.status === 'failed' && await transition(db, {
        requestId: id,
        from: 'failed',
        to: 'received',
        actor: { type: 'user', userId: user.id },
        action: 'manual_retry',
    });

    if (!requeued) {
        throw createError({ statusCode: 409, statusMessage: `Request is ${request.status}; only failed (or stalled) requests can be retried` });
    }

    return { status: await processRequest(db, id, config.llmModel) };
});
