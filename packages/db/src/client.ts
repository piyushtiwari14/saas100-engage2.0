import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const url = process.env.DATABASE_URL ?? 'postgresql://engage:engage_dev_password@localhost:5432/engage';

// postgres() connects lazily, so importing this module needs no live DB.
export const db = drizzle(postgres(url), { schema });
export type Db = typeof db;
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];
