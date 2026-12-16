import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { env } from "@/env";
import { connectDb } from "@/utils/db-connection";

const MIGRATIONS_DIR = join(import.meta.dir, "..", "migrations");
const LOCK_ID = 727001; // qualquer número fixo, só precisa ser sempre o mesmo

const db = await connectDb(env.DATABASE_URL);

try {
  await db`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  const files = (await readdir(MIGRATIONS_DIR))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  let applied = 0;

  for (const name of files) {
    const sql = await Bun.file(join(MIGRATIONS_DIR, name)).text();

    const ran = await db.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(${LOCK_ID})`;

      const [done] =
        await tx`SELECT 1 FROM schema_migrations WHERE name = ${name}`;
      if (done) return false;

      await tx.unsafe(sql);
      await tx`INSERT INTO schema_migrations (name) VALUES (${name})`;
      return true;
    });

    if (ran) {
      console.log(`✔ ${name}`);
      applied++;
    }
  }

  console.log(
    applied ? `${applied} migration(s) aplicada(s).` : "Nada para migrar.",
  );
} catch (err) {
  console.error("✖ Falha na migration:", err);
  process.exitCode = 1;
} finally {
  await db.close();
}
