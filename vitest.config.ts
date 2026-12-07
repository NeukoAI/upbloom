import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{apps,packages,plugins}/*/tests/**/*.test.ts"],
    sequence: { shuffle: true },
    env: { DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres" },
  },
});
