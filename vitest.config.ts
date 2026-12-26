import { defineConfig } from "vitest/config";

const resolve = { alias: { "@": new URL("./src", import.meta.url).pathname } };

export default defineConfig({
  test: {
    projects: [
      { resolve, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        resolve,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: "tests/integration/global-setup.ts",
          setupFiles: "tests/integration/setup.ts",
          testTimeout: 20_000,
        },
      },
    ],
  },
});
