import { defineConfig } from "@hey-api/openapi-ts"

// Types et schémas Zod seuls : les appels HTTP restent ceux de src/server/agent-os/client.ts.
export default defineConfig({
  input: "src/server/agent-os/openapi.json",
  output: { path: "src/generated/agent-os" },
  plugins: ["@hey-api/typescript", "zod"],
})
