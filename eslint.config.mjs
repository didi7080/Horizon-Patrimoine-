import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Service worker statique : hors du projet TypeScript, scope global
    // différent (ServiceWorkerGlobalScope), pas de règles React/Next à y appliquer.
    "public/sw.js",
    // Projet Expo/React Native séparé, avec son propre eslint.config.js et tsconfig.json.
    "mobile/**",
  ]),
]);

export default eslintConfig;
