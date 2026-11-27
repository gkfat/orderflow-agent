import { eq } from 'drizzle-orm';
import type { H3Event } from 'h3';
import { z } from 'zod/v4';
import { useDb } from '../db/client';
import { users } from '../db/schema';
import { canAccessRequest } from '../services/access';
import { writeAudit } from '../services/requestStore';
import type { UserRole } from '../../shared/domain';

export const SESSION_COOKIE = 'orderflow_demo_user';

export type CurrentUser = {
    id: string;
    name: string;
    role: UserRole;
};

const UserIdSchema = z.uuid();

/**
 * Demo identity: the visitor picks one of the seeded demo users and the id is kept in a cookie.
 * The role is always read from the database, never from the client.
 */
export async function getCurrentUser(event: H3Event): Promise<CurrentUser | null> {
    const parsed = UserIdSchema.safeParse(getCookie(event, SESSION_COOKIE));

    if (!parsed.success) return null;

    const [user] = await useDb().select().from(users).where(eq(users.id, parsed.data));

    return user ?? null;
}

export async function requireUser(event: H3Event): Promise<CurrentUser> {
    const user = await getCurrentUser(event);

    if (!user) {
        throw createError({ statusCode: 401, statusMessage: 'Select a demo user first' });
    }

    return user;
}

/** Rejects and audits (Authorization Failure) when the user's role is not allowed. */
export async function requireRole(
    event: H3Event,
    allowed: readonly UserRole[],
    context: { requestId: string | null; action: string },
): Promise<CurrentUser> {
    const user = await requireUser(event);

    if (allowed.includes(user.role)) return user;

    await writeAudit(useDb(), {
        requestId: context.requestId,
        actor: { type: 'user', userId: user.id },
        action: `${context.action}_denied`,
        failureType: 'authorization_failure',
        detail: { role: user.role, allowed },
    });

    throw createError({ statusCode: 403, statusMessage: `Role "${user.role}" cannot ${context.action}` });
}

/** Read access to one request: 404 (not 403) when out of scope, so existence is not revealed. */
export async function requireReadableRequest(event: H3Event, requestId: string): Promise<CurrentUser> {
    const user = await requireUser(event);

    if (!(await canAccessRequest(useDb(), user, requestId))) {
        throw createError({ statusCode: 404, statusMessage: 'Request not found' });
    }

    return user;
}

/**
 * Write access to one request: role check first, then ownership (sales only act on their own customers).
 * Both failures are audited as Authorization Failure.
 */
export async function requireRequestAction(
    event: H3Event,
    requestId: string,
    allowed: readonly UserRole[],
    action: string,
): Promise<CurrentUser> {
    const user = await requireRole(event, allowed, { requestId, action });

    if (await canAccessRequest(useDb(), user, requestId)) return user;

    await writeAudit(useDb(), {
        requestId,
        actor: { type: 'user', userId: user.id },
        action: `${action}_denied`,
        failureType: 'authorization_failure',
        detail: { role: user.role, reason: 'not the responsible sales rep for this customer' },
    });

    throw createError({ statusCode: 403, statusMessage: 'This request belongs to another sales rep\'s customer' });
}
