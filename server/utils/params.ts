import type { H3Event } from 'h3';
import { z } from 'zod/v4';

const IdSchema = z.uuid();

export function requireIdParam(event: H3Event): string {
    const parsed = IdSchema.safeParse(getRouterParam(event, 'id'));

    if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid request id' });

    return parsed.data;
}
