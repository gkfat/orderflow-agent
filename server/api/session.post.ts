import { eq } from 'drizzle-orm';
import { z } from 'zod/v4';
import { useDb } from '../db/client';
import { users } from '../db/schema';
import { SESSION_COOKIE } from '../utils/auth';

const BodySchema = z.object({ userId: z.uuid() });

export default defineEventHandler(async (event) => {
    const { userId } = await readValidatedBody(event, (input) => BodySchema.parse(input));
    const [user] = await useDb().select().from(users).where(eq(users.id, userId));

    if (!user) throw createError({ statusCode: 404, statusMessage: 'Demo user not found' });

    setCookie(event, SESSION_COOKIE, user.id, {
        httpOnly: true,
        sameSite: 'lax',
        secure: !import.meta.dev,
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
    });

    return { current: user };
});
