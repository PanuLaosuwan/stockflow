ALTER TABLE "Event"
  ADD COLUMN "venue" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "startDate" DATE,
  ADD COLUMN "endDate" DATE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_date_range_check"
  CHECK (("startDate" IS NULL AND "endDate" IS NULL) OR
    ("startDate" IS NOT NULL AND "endDate" IS NOT NULL AND "endDate" >= "startDate"));
