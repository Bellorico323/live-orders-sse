import { SQL } from "bun";

export async function connectDb(url: string) {
  const db = new SQL(url);
  await db`SELECT 1`;
  return db;
}

export type Db = ReturnType<typeof connectDb>;
