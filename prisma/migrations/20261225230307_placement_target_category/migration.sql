-- Seuls les placements investis (actions, or, crypto) portent une cible.
ALTER TABLE "finances"."Placement" ADD CONSTRAINT "Placement_targetShare_category_check" CHECK (("category" IN ('EPARGNE', 'RETRAITE')) = ("targetShare" IS NULL));
