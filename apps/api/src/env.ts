import z from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string(),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error("Invalid environment variables");
  console.error(z.prettifyError(_env.error));
  process.exit(1);
}

export const env = _env.data;
