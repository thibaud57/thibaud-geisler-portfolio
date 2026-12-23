-- Un chantier devient des epics et leurs tâches : le groupe en texte libre devient un epic, un livrable devient une tâche.

-- Ce que la conversion ne sait pas garder se retire avant, depuis l'app : la migration s'arrête plutôt que de le perdre.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "freelance"."WorkstreamDeliverable" WHERE "fileKey" IS NOT NULL) THEN
    RAISE EXCEPTION 'Des livrables portent encore un fichier : le retirer avant cette migration.';
  END IF;
  IF EXISTS (SELECT 1 FROM "freelance"."WorkstreamTask" WHERE "ticketRef" IS NOT NULL OR "ticketUrl" IS NOT NULL) THEN
    RAISE EXCEPTION 'Des tâches portent encore un ticket : le retirer avant cette migration.';
  END IF;
END $$;

-- CreateTable
CREATE TABLE "freelance"."WorkstreamEpic" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "workstreamId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "WorkstreamEpic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkstreamEpic_workstreamId_name_key" ON "freelance"."WorkstreamEpic"("workstreamId", "name");

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamEpic" ADD CONSTRAINT "WorkstreamEpic_workstreamId_fkey" FOREIGN KEY ("workstreamId") REFERENCES "freelance"."Workstream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "freelance"."WorkstreamTask" ADD COLUMN "epicId" TEXT;

-- Un epic se date du premier travail fait en lui, pas du jour de sa saisie : c'est l'ordre d'affichage.
INSERT INTO "freelance"."WorkstreamEpic" ("id", "name", "workstreamId", "createdAt", "updatedAt")
SELECT uuidv7(), item."group", item."workstreamId", min(item.day)::timestamp AT TIME ZONE 'UTC', now()
FROM (
  SELECT "workstreamId", "group", COALESCE("doneOn", "createdAt"::date) AS day, "createdAt"
  FROM "freelance"."WorkstreamTask"
  UNION ALL
  SELECT "workstreamId", "group", CASE WHEN "status" = 'FAIT' THEN "statusChangedOn" ELSE "createdAt"::date END, "createdAt"
  FROM "freelance"."WorkstreamDeliverable"
) AS item
WHERE item."group" IS NOT NULL
GROUP BY item."workstreamId", item."group"
ORDER BY min(item."createdAt");

UPDATE "freelance"."WorkstreamTask" AS task
SET "epicId" = epic."id"
FROM "freelance"."WorkstreamEpic" AS epic
WHERE epic."workstreamId" = task."workstreamId" AND epic."name" = task."group";

-- Un livrable fait devient une tâche cochée du même jour, tout autre une tâche ouverte. Celui qui porte le nom d'un epic ou le libellé d'une tâche de son chantier les redit : il n'en ajoute pas.
INSERT INTO "freelance"."WorkstreamTask" ("id", "label", "doneOn", "workstreamId", "epicId", "createdAt", "updatedAt")
SELECT deliverable."id", deliverable."label",
  CASE WHEN deliverable."status" = 'FAIT' THEN deliverable."statusChangedOn" END,
  deliverable."workstreamId", epic."id", deliverable."createdAt", deliverable."updatedAt"
FROM "freelance"."WorkstreamDeliverable" AS deliverable
LEFT JOIN "freelance"."WorkstreamEpic" AS epic
  ON epic."workstreamId" = deliverable."workstreamId" AND epic."name" = deliverable."group"
WHERE NOT EXISTS (
  SELECT 1 FROM "freelance"."WorkstreamTask" AS task
  WHERE task."workstreamId" = deliverable."workstreamId" AND task."label" = deliverable."label"
) AND NOT EXISTS (
  SELECT 1 FROM "freelance"."WorkstreamEpic" AS named
  WHERE named."workstreamId" = deliverable."workstreamId" AND named."name" = deliverable."label"
);

-- Une tâche n'a pas d'emplacement : le lien ou la référence d'un livrable passe en note du chantier, sauf une référence qui répète son libellé.
INSERT INTO "freelance"."WorkstreamNote" ("id", "date", "text", "workstreamId", "updatedAt")
SELECT uuidv7(), "statusChangedOn", "label" || ' : ' || COALESCE("url", "reference"), "workstreamId", now()
FROM "freelance"."WorkstreamDeliverable"
WHERE COALESCE("url", "reference") <> "label";

-- AddForeignKey
ALTER TABLE "freelance"."WorkstreamTask" ADD CONSTRAINT "WorkstreamTask_epicId_fkey" FOREIGN KEY ("epicId") REFERENCES "freelance"."WorkstreamEpic"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "freelance"."WorkstreamTask" DROP COLUMN "group", DROP COLUMN "ticketRef", DROP COLUMN "ticketUrl";

-- DropTable
DROP TABLE "freelance"."WorkstreamDeliverable";

-- DropEnum
DROP TYPE "freelance"."DeliverableStatus";
