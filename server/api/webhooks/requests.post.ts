import {
    and,
    count,
    eq,
    gt,
    sql,
} from 'drizzle-orm';
import { z } from 'zod/v4';
import { useDb } from '../../db/client';
import { requests } from '../../db/schema';
import { processRequest } from '../../services/pipeline';
import { writeAudit } from '../../services/requestStore';

const BodySchema = z.object({
    // Idempotency key from the source system (message id); the demo form sends a UUID
    sourceId: z.string().trim().min(1).max(200),
    channel: z.enum(['webhook', 'form']).default('webhook'),
    text: z.string().trim().min(10).max(20_000),
});

export default defineEventHandler(async (event) => {
    const body = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const db = useDb();
    const config = useRuntimeConfig(event);

    const [existing] = await db.select().from(requests).where(eq(requests.sourceId, body.sourceId));

    if (existing) {
        await writeAudit(db, {
            requestId: existing.id, actor: { type: 'system' }, action: 'duplicate_submission_ignored', detail: { sourceId: body.sourceId },
        });

        return { duplicate: true, id: existing.id, status: existing.status };
    }

    const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown';
    const since = sql`now() - interval '1 day'`;
    const [perIp] = await db.select({ total: count() }).from(requests)
        .where(and(eq(requests.submitterIp, ip), gt(requests.createdAt, since)));
    const [overall] = await db.select({ total: count() }).from(requests).where(gt(requests.createdAt, since));

    if ((perIp?.total ?? 0) >= Number(config.demoDailyLimit) || (overall?.total ?? 0) >= Number(config.demoGlobalDailyLimit)) {
        throw createError({ statusCode: 429, statusMessage: 'Demo daily limit reached, please try again tomorrow' });
    }

    const inserted = await db.insert(requests)
        .values({ sourceId: body.sourceId, channel: body.channel, rawText: body.text, submitterIp: ip })
        .onConflictDoNothing({ target: requests.sourceId })
        .returning();
    const created = inserted[0];

    if (!created) {
        // Concurrent submission with the same sourceId won the insert
        const [winner] = await db.select().from(requests).where(eq(requests.sourceId, body.sourceId));

        return { duplicate: true, id: winner?.id ?? null, status: winner?.status ?? null };
    }

    await writeAudit(db, {
        requestId: created.id, actor: { type: 'system' }, action: 'received', toStatus: 'received', detail: { channel: body.channel },
    });

    setResponseStatus(event, 201);

    const status = await processRequest(db, created.id, config.llmModel);

    // Only id + status: the content stays behind the role / ownership checks of the read endpoints
    return { duplicate: false, id: created.id, status };
});
