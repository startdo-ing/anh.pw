-- Calendar event colours.
--
-- Every event and meeting gets a stored colour (an index into the calendar's
-- palette of 7) so it looks the same in every month and every view. New items
-- pick a colour that differs from the events around them; this backfills the
-- existing ones.

ALTER TABLE "schedule_items" ADD COLUMN IF NOT EXISTS "color" smallint;

-- Backfill in start-date order. Neighbouring events in time get consecutive
-- palette slots, and the palette is ordered so consecutive slots are far apart in
-- hue, so events that overlap or follow each other do not look alike.
UPDATE "schedule_items" AS s
SET "color" = r.slot
FROM (
  SELECT
    "id",
    ((row_number() OVER (ORDER BY "date_str", "id") - 1) % 7)::smallint AS slot
  FROM "schedule_items"
) AS r
WHERE s."id" = r."id"
  AND s."color" IS NULL;
