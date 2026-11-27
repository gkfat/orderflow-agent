import { asc } from 'drizzle-orm';
import { useDb } from '../db/client';
import { users } from '../db/schema';
import { getCurrentUser } from '../utils/auth';

export default defineEventHandler(async (event) => {
    const [current, demoUsers] = await Promise.all([
        getCurrentUser(event),
        useDb().select().from(users).orderBy(asc(users.role), asc(users.name)),
    ]);

    return { current, users: demoUsers };
});
