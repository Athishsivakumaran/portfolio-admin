import type { FastifyInstance } from "fastify";
import type { PoolClient } from "pg";

export async function withTransaction<T>(
  app: FastifyInstance,
  runner: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await app.db.connect();
  try {
    await client.query("BEGIN");
    const result = await runner(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
