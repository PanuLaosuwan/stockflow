ALTER TABLE "Product" DROP CONSTRAINT "Product_category_check";
ALTER TABLE "Product" ADD CONSTRAINT "Product_category_check"
CHECK ("category" IN ('เบียร์','เหล้า','มิกเซอร์','น้ำเปล่า','บรรจุภัณฑ์','ของแจก','merchandise','ไซรัป','อื่นๆ'));
