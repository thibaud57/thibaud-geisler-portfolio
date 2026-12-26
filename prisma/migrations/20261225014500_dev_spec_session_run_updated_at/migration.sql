-- Les sessions déjà là prennent la date de création de leur run : jamais après la mise à jour d'agent-os, que la
-- lecture suivante rétablit. La date d'écriture de l'app, plus tardive, ferait ignorer cette lecture.
ALTER TABLE "dev_tracking"."DevSpecSession" ADD COLUMN     "runUpdatedAt" TIMESTAMPTZ;
UPDATE "dev_tracking"."DevSpecSession" SET "runUpdatedAt" = "runCreatedAt";
ALTER TABLE "dev_tracking"."DevSpecSession" ALTER COLUMN "runUpdatedAt" SET NOT NULL;
