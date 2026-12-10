import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    // Les specs sous e2e/ utilisent @playwright/test (npm run test:e2e), pas Vitest.
    // mobile/ est un projet Expo/React Native séparé, avec ses propres outils.
    exclude: ["**/node_modules/**", "**/e2e/**", "**/mobile/**"],
  },
});
