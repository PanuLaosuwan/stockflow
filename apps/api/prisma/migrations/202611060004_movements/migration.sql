CREATE TABLE "Movement" (
 "id" TEXT PRIMARY KEY, "code" SERIAL NOT NULL UNIQUE, "requestId" TEXT NOT NULL UNIQUE, "requestHash" TEXT NOT NULL,
 "eventId" TEXT NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "kind" TEXT NOT NULL CHECK ("kind" IN ('TRANSFER','ISSUE','DAMAGE','LOSS')),
 "status" TEXT NOT NULL CHECK ("status" IN ('PENDING','CONFIRMED')),
 "sourceId" TEXT NOT NULL, "destinationId" TEXT,
 "businessDate" DATE NOT NULL, "occurredAt" TIMESTAMPTZ(3) NOT NULL, "reason" TEXT NOT NULL,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL,
 "confirmedAt" TIMESTAMPTZ(3),
 "createdById" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "updatedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "confirmedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "version" INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY ("eventId","sourceId") REFERENCES "Point"("eventId","id") ON DELETE NO ACTION ON UPDATE CASCADE,
 FOREIGN KEY ("eventId","destinationId") REFERENCES "Point"("eventId","id") ON DELETE NO ACTION ON UPDATE CASCADE,
 CHECK (("kind"='TRANSFER' AND "destinationId" IS NOT NULL AND "sourceId"<>"destinationId") OR ("kind"<>'TRANSFER' AND "destinationId" IS NULL AND "status"='CONFIRMED'))
);
CREATE INDEX "Movement_eventId_businessDate_idx" ON "Movement"("eventId","businessDate");
CREATE INDEX "Movement_sourceId_idx" ON "Movement"("sourceId");
CREATE INDEX "Movement_destinationId_idx" ON "Movement"("destinationId");
CREATE TABLE "MovementLine" (
 "movementId" TEXT NOT NULL REFERENCES "Movement"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "productId" TEXT NOT NULL REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "quantity" INTEGER NOT NULL CHECK ("quantity">0), "position" INTEGER NOT NULL,
 PRIMARY KEY ("movementId","productId")
);
CREATE INDEX "MovementLine_productId_idx" ON "MovementLine"("productId");
