import { asc } from 'drizzle-orm';
import { useDb } from '../db/client';
import { products } from '../db/schema';

/** Simulated product master (read-only), used by the review screen and the demo samples. */
export default defineEventHandler(async () => useDb().select().from(products).orderBy(asc(products.sku)));
