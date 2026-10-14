-- Surviving sessions approximate historical sign-in, including password rotations.
-- Accounts without surviving evidence retain NULL; future email sign-ins stamp the field.
UPDATE "users" AS "account"
SET "last_sign_in_at" = "history"."last_sign_in_at"
FROM (
  SELECT "user_id", max("created_at") AS "last_sign_in_at"
  FROM "sessions"
  GROUP BY "user_id"
) AS "history"
WHERE "account"."id" = "history"."user_id";
