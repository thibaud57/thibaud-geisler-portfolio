// Après vitest.env-loader.ts : un accès accidentel à la base échoue au lieu de viser celle de dev.
process.env["DATABASE_URL"] = "postgresql://invalid@127.0.0.1:1/none"
