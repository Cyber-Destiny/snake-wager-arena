import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Standalone from vite.config.ts on purpose. That file comes from
// @lovable.dev/vite-tanstack-config and pulls in the full app toolchain
// (TanStack Start, nitro, tailwind); none of it is needed to exercise pure
// logic, and loading it here would couple the tests to Lovable's build.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
