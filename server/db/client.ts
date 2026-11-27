import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

export type Database = ReturnType<typeof createDatabase>;

function createDatabase(connectionString: string) {
    const pool = new pg.Pool({
        connectionString,
        max: 5,
        connectionTimeoutMillis: 10_000,
        idleTimeoutMillis: 30_000,
    });

    pool.on('error', (error) => {
        console.error('[db] idle client error:', error);
    });

    return drizzle(pool, { schema });
}

let database: Database | undefined;

export function useDb(): Database {
    if (database) return database;

    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
        throw new Error('DATABASE_URL is not set');
    }

    database = createDatabase(connectionString);

    return database;
}
