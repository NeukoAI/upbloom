import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{apps,packages,plugins}/*/tests/**/*.test.ts"],
    sequence: { shuffle: true },
  },
});
