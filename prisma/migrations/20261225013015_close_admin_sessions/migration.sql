-- Une session garde l'échéance fixée à sa création : celles d'avant cette version valaient encore 7 jours.
DELETE FROM "auth"."session";
