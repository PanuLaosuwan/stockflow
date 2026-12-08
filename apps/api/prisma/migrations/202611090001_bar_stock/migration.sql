ALTER TABLE "Point" ADD COLUMN "primaryStockId" TEXT;
ALTER TABLE "Point" ADD CONSTRAINT "Point_eventId_primaryStockId_fkey"
  FOREIGN KEY ("eventId","primaryStockId") REFERENCES "Point"("eventId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Point" ADD CONSTRAINT "Point_bar_stock_kind_check"
  CHECK ("primaryStockId" IS NULL OR ("kind" = 'BAR' AND "primaryStockId" <> "id"));
CREATE INDEX "Point_eventId_primaryStockId_idx" ON "Point"("eventId","primaryStockId");
