ALTER TABLE "Product" DROP CONSTRAINT "Product_secondaryUnit_check";
ALTER TABLE "Product" ADD CONSTRAINT "Product_secondaryUnit_check"
  CHECK ("secondaryUnit" IN ('','กระป๋อง','ขวด','ชิ้น'));
ALTER TABLE "Product" ADD CONSTRAINT "Product_primary_only_factor_check"
  CHECK ("secondaryUnit" <> '' OR "unitsPerPrimary" = 1);
