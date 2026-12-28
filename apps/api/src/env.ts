import z from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string(),
  SIM_ACTIVE: z.coerce.number().int().positive().default(300),
  SIM_RATE: z.coerce.number().positive().default(5),
  // Injeção de falha: fração de NOTIFY descartados de propósito (0 a 1).
  DROP_RATE: z.coerce.number().min(0).max(1).default(0),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error("Invalid environment variables");
  console.error(z.prettifyError(_env.error));
  process.exit(1);
}

export const env = _env.data;
