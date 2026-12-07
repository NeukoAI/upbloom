export const logError = (error: unknown, request: { method: string; path: string }): void => {
  const detail =
    error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : { message: String(error) };
  process.stderr.write(
    `${JSON.stringify({ level: "error", at: new Date().toISOString(), ...request, ...detail })}\n`,
  );
};
