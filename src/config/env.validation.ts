export function validateEnv(config: Record<string, unknown>) {
  const port = Number(config.PORT ?? 4000);

  if (Number.isNaN(port)) {
    throw new Error('PORT must be a valid number');
  }

  return {
    ...config,
    PORT: port,
  };
}
