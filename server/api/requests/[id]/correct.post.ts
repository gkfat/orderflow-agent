import { eq } from 'drizzle-orm';
import { z } from 'zod/v4';
import { useDb } from '../../../db/client';
import { requests } from '../../../db/schema';
import { applyRules } from '../../../services/pipeline';
import { writeAudit } from '../../../services/requestStore';
import { requireRequestAction } from '../../../utils/auth';
import { requireIdParam } from '../../../utils/params';
import { ExtractionSchema } from '../../../../shared/domain';

const BodySchema = z.object({ extraction: ExtractionSchema });

/** Operator fixes the fields of a needs_review request; rules run again before it can reach approval. */
export default defineEventHandler(async (event) => {
    const id = requireIdParam(event);
    const { extraction } = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const user = await requireRequestAction(event, id, ['sales', 'approver'], 'correct');
    const db = useDb();
    const [request] = await db.select().from(requests).where(eq(requests.id, id));

    if (!request) throw createError({ statusCode: 404, statusMessage: 'Request not found' });
    if (request.status !== 'needs_review') {
        throw createError({ statusCode: 409, statusMessage: `Request is ${request.status}, not needs_review` });
    }

    const actor = { type: 'user', userId: user.id } as const;

    await writeAudit(db, {
        requestId: id, actor, action: 'human_corrected', detail: { before: request.extraction, after: extraction },
    });

    const status = await applyRules(db, id, 'needs_review', extraction, actor);

    return { status };
});
