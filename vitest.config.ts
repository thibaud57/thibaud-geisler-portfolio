import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"

const INTEGRATION_TESTS = ["src/**/*.integration.test.{ts,tsx}"]
// Le code serveur tourne avec le FormData, le File et le fetch de Node, comme en production.
// `og-fonts` rend un vrai PNG sans base ni DOM : sa place est ici, sous un nom que le motif DOM exclut.
const SERVER_TESTS = [
  "src/server/**/*.test.{ts,tsx}",
  "src/app/api/**/*.test.{ts,tsx}",
  "src/app/**/route.test.ts",
  "src/lib/seo/og-fonts.test.tsx",
]
// jsdom se paie à chaque fichier : réservé à ceux qui rendent un composant (`*.test.tsx`) ou un hook.
const DOM_TESTS = ["src/**/*.test.tsx", "src/**/use-*.test.ts"]

// next-intl ESM-only importe `next/navigation` sans extension `.js` (cf. vercel/next.js#77200) ;
// inline force Vite (pas Node strict ESM) à résoudre. Solution officielle next-intl.dev/docs/environments/testing
const INLINE_NEXT_INTL = { deps: { inline: ["next-intl"] } }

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
    setupFiles: ["./vitest.env-loader.ts"],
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
          name: "dom",
          environment: "jsdom",
          // Matchers jest-dom et polyfills jsdom : inutiles hors du DOM.
          setupFiles: ["./vitest.setup.ts"],
          include: DOM_TESTS,
          exclude: [...INTEGRATION_TESTS, ...SERVER_TESTS],
          server: INLINE_NEXT_INTL,
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          // `vitest doctor` valide `isolate: false` ici (2026-12-09, -39 %), pas sur `dom` ni `server` : un mock ou
          // un global posé par un fichier y fuit dans le suivant. Les deux options rendent à chaque test
          // ses espions et globals d'origine.
          isolate: false,
          restoreMocks: true,
          unstubGlobals: true,
          include: ["src/**/*.test.ts"],
          exclude: [...INTEGRATION_TESTS, ...SERVER_TESTS, ...DOM_TESTS],
        },
      },
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: SERVER_TESTS,
          exclude: INTEGRATION_TESTS,
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          include: INTEGRATION_TESTS,
          globalSetup: ["./vitest.global-setup.ts"],
          setupFiles: ["./vitest.test-database.ts"],
          // Prisma et les modules natifs posent problème en threads (doc Vitest `pool`).
          pool: "forks",
        },
      },
    ],
  },
})
