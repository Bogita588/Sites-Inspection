import { sql } from 'drizzle-orm';
import { db } from '../../database/index.js';
import type { HealthRepository } from './types.js';

export const healthRepository: HealthRepository = {
  async checkDatabase() {
    await db.execute(sql`SELECT 1`);
    return true;
  },
};
