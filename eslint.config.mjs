import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"
import prettier from "eslint-config-prettier/flat"
import tseslint from "typescript-eslint"

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Un nombre interpole dans un template n'a qu'un seul rendu possible, contrairement
      // a un objet ("[object Object]") ou a un nullish ("undefined") qui restent interdits.
      // Sans ca, chaque `${size}px` d'une valeur CSS demanderait un String() autour.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      // Le rest destructuring (`const { sensible, ...safe } = obj`) est un pattern légitime
      // pour omettre des clés d'un objet, pas du code mort.
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
      // Absentes des presets. Aux options par defaut, un `default` ne masque pas le cas oublie d'une union
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/prefer-readonly": "error",
    },
  },
  {
    // Un mock se lit par reference (`expect(transporter.sendMail)`, `vi.mocked(transporter.sendMail)`),
    // jamais appele : il n'y a aucun `this` a perdre. `vi.mocked()` ne suffit pas a satisfaire la regle,
    // la lecture de `transporter.sendMail` est deja la reference non liee. La regle reste armee sur src/.
    files: ["**/*.test.ts", "**/*.test.tsx", "vitest.setup.ts"],
    rules: {
      "@typescript-eslint/unbound-method": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Historique local VSCode (deja gitignore, jamais du code source)
    ".history/**",
    // Code généré (client Prisma, types et schémas Zod d'agent-os), gitignoré : non maintenu à la main
    "src/generated/**",
    // Rapport de couverture de Vitest (gitignoré) : ses scripts portent des eslint-disable inutiles
    "coverage/**",
    // Outillage Claude Code, sans code applicatif ; ses worktrees d'agents copient tout le depot
    ".claude/**",
    // Copies locales des artifacts de la maquette et du design system (gitignore), jamais du code du projet
    ".design-sync/maquette/**",
    ".design-sync/design-system/**",
  ]),
  // En dernier : il desactive des regles de style, tout bloc place apres les retablirait
  prettier,
])

export default eslintConfig
