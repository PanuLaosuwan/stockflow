CREATE UNIQUE INDEX "Point_eventId_id_key" ON "Point"("eventId", "id");
CREATE TABLE "Receipt" (
 "id" TEXT PRIMARY KEY, "code" SERIAL NOT NULL UNIQUE,
 "requestId" TEXT NOT NULL UNIQUE, "requestHash" TEXT NOT NULL,
 "eventId" TEXT NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "stockPointId" TEXT NOT NULL,
 "receivedAt" TIMESTAMPTZ(3) NOT NULL, "note" TEXT NOT NULL DEFAULT '',
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL,
 "createdById" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "updatedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 "version" INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY ("eventId", "stockPointId") REFERENCES "Point"("eventId", "id") ON DELETE NO ACTION ON UPDATE CASCADE
);
CREATE INDEX "Receipt_eventId_receivedAt_idx" ON "Receipt"("eventId", "receivedAt");
CREATE INDEX "Receipt_stockPointId_idx" ON "Receipt"("stockPointId");
CREATE TABLE "ReceiptLine" (
 "receiptId" TEXT NOT NULL REFERENCES "Receipt"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "productId" TEXT NOT NULL REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "quantity" INTEGER NOT NULL CHECK ("quantity" > 0), "position" INTEGER NOT NULL,
 PRIMARY KEY ("receiptId", "productId")
);
CREATE INDEX "ReceiptLine_productId_idx" ON "ReceiptLine"("productId");
