CREATE TABLE "InventoryCount" (
"id" TEXT NOT NULL PRIMARY KEY, "eventId" TEXT NOT NULL, "pointId" TEXT NOT NULL, "productId" TEXT NOT NULL,
"businessDate" DATE NOT NULL, "round" TEXT NOT NULL, "countedAt" TIMESTAMPTZ(3) NOT NULL,
"dryUnits" INTEGER NOT NULL CHECK ("dryUnits" >= 0), "wetUnits" INTEGER NOT NULL CHECK ("wetUnits" >= 0),
"wetMl" DECIMAL(14,3) NOT NULL CHECK ("wetMl" >= 0), "version" INTEGER NOT NULL DEFAULT 1,
"actorId" TEXT, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL,
FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE,
FOREIGN KEY ("eventId", "pointId") REFERENCES "Point"("eventId", "id") ON DELETE NO ACTION,
FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE,
FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL);
CREATE UNIQUE INDEX "InventoryCount_eventId_pointId_productId_businessDate_round_key" ON "InventoryCount"("eventId", "pointId", "productId", "businessDate", "round");
CREATE INDEX "InventoryCount_eventId_businessDate_idx" ON "InventoryCount"("eventId", "businessDate");
CREATE INDEX "InventoryCount_pointId_idx" ON "InventoryCount"("pointId");
CREATE INDEX "InventoryCount_productId_idx" ON "InventoryCount"("productId");
