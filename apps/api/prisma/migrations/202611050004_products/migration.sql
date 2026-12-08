CREATE TABLE "Product" (
 "id" TEXT PRIMARY KEY, "code" SERIAL NOT NULL UNIQUE, "name" TEXT NOT NULL,
 "category" TEXT NOT NULL CHECK ("category" IN ('เบียร์','เหล้า','มิกเซอร์','น้ำเปล่า','บรรจุภัณฑ์','ของแจก','merchandise')),
 "primaryUnit" TEXT NOT NULL CHECK ("primaryUnit" IN ('ถาด','แพค','ขวด','ชิ้น','ลัง','กล่อง','ถุง')),
 "secondaryUnit" TEXT NOT NULL CHECK ("secondaryUnit" IN ('กระป๋อง','ขวด','ชิ้น')),
 "unitsPerPrimary" INTEGER NOT NULL CHECK ("unitsPerPrimary" >= 1),
 "volumeMl" DOUBLE PRECISION CHECK ("volumeMl" > 0 AND "volumeMl" < 'Infinity'::float8),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "EventProduct" (
 "eventId" TEXT NOT NULL REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "productId" TEXT NOT NULL REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "position" INTEGER NOT NULL,
 PRIMARY KEY ("eventId", "productId")
);
CREATE INDEX "EventProduct_eventId_position_idx" ON "EventProduct"("eventId", "position");
