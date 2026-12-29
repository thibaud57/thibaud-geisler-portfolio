import nextEnv from "@next/env"

import { TEST_FILES_KEY } from "./src/testing/private-files"

process.env["SKIP_ENV_VALIDATION"] = "true"
nextEnv.loadEnvConfig(process.cwd())

// Valeur fixe pour les assertions SEO (canonical, openGraph.url, languages alternates) :
// override systématique du .env dev (qui pointe sur localhost) afin que `@/env` retourne
// une URL stable, et que `seo.test.ts` puisse retirer `vi.mock('@/env')` (fragile sous
// Vitest 4 + projects, cf. vitest#6258).
process.env["NEXT_PUBLIC_SITE_URL"] = "https://thibaud-geisler.com"

// Prime sur la clé du poste.
process.env["PRIVATE_FILES_KEY"] = TEST_FILES_KEY

// R2 factice, qui prime sur celui du poste : aucun test ne doit pouvoir atteindre un vrai bucket.
Object.assign(process.env, {
  R2_ACCOUNT_ID: "test-account",
  R2_ASSETS_ACCESS_KEY_ID: "test-access-key",
  R2_ASSETS_SECRET_ACCESS_KEY: "test-secret-key",
  R2_ASSETS_BUCKET: "test-bucket",
  R2_ADMIN_ACCESS_KEY_ID: "test-admin-access-key",
  R2_ADMIN_SECRET_ACCESS_KEY: "test-admin-secret-key",
  R2_ADMIN_BUCKET: "test-admin-bucket",
})
