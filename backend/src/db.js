// PostgreSQL connection pool (the `pg` library).
//
// The rest of the API only uses two methods, so tests can pass a
// PGlite-backed object with the same shape instead of a real pool:
//   db.query(text, params)      -> { rows, rowCount }
//   db.transaction(callback)    -> runs callback(tx) atomically,
//                                  tx.query has the same shape.

import pg from "pg";

// Return numeric columns as JavaScript numbers, not strings.
// (Prices in MAD fit safely in a double for this project.)
pg.types.setTypeParser(1700, (value) => Number(value));

// options lets the serverless entry point (api/index.js) shrink the
// pool: each warm Vercel instance keeps its own pool, and Neon pooled
// connections do the real multiplexing. Locally the pg defaults are
// fine, so server.js passes nothing.
export function createDb(connectionString, options = {}) {
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? 10,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 0,
    // Hosted Postgres (Neon) requires TLS; a local database usually
    // has none. The connection string decides via ?sslmode=require.
    ssl: connectionString.includes("sslmode=require")
      ? { rejectUnauthorized: false }
      : undefined,
  });

  return {
    query: (text, params) => pool.query(text, params),

    async transaction(callback) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await callback({
          query: (text, params) => client.query(text, params),
        });
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },

    end: () => pool.end(),
  };
}
