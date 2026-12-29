// Clés fictives des fichiers privés. L'échantillon figé de `private-files.test.ts` dépend de la première.
export const TEST_FILES_KEY = Buffer.alloc(32, 7).toString("base64")

export const OTHER_FILES_KEY = Buffer.alloc(32, 8).toString("base64")
