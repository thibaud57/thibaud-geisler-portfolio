import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      "server-only": new URL("./__mocks__/server-only.ts", import.meta.url).pathname,
    },
  },
  test: {
    globals: true,
    setupFiles: ["./vitest.env-loader.ts", "./vitest.setup.ts"],
    exclude: ["**/node_modules/**", "**/.next/**", "**/dist/**"],
    coverage: {
      provider: "v8",
      include: [
        "src/server/**",
        "src/lib/**",
        "src/hooks/**",
        "src/i18n/**",
        "src/app/api/**",
        "src/config/**",
      ],
      exclude: ["src/generated/**", "src/testing/**", "**/*.test.*"],
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: [
            "src/**/*.integration.test.{ts,tsx}",
            "src/server/**",
            "src/app/api/**",
            "src/app/**/route.test.ts",
          ],
          // next-intl ESM-only importe `next/navigation` sans extension `.js` (cf. vercel/next.js#77200) ;
          // inline force Vite (pas Node strict ESM) à résoudre. Solution officielle next-intl.dev/docs/environments/testing
          server: { deps: { inline: ["next-intl"] } },
        },
      },
      {
        extends: true,
        test: {
          // Le code serveur tourne avec le FormData, le File et le fetch de Node, comme en production.
          name: "server",
          environment: "node",
          include: [
            "src/server/**/*.test.{ts,tsx}",
            "src/app/api/**/*.test.{ts,tsx}",
            "src/app/**/route.test.ts",
          ],
          exclude: ["src/**/*.integration.test.{ts,tsx}"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          include: ["src/**/*.integration.test.{ts,tsx}"],
          globalSetup: ["./vitest.global-setup.ts"],
          setupFiles: ["./vitest.test-database.ts"],
          pool: "forks",
          fileParallelism: false,
        },
      },
    ],
  },
})
