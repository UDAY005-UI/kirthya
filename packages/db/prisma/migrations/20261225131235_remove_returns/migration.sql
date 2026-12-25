/*
  Warnings:

  - The values [RETURN_REQUESTED,RETURNED] on the enum `OrderStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `isReplaceable` on the `OrderItem` table. All the data in the column will be lost.
  - You are about to drop the column `isReturnable` on the `OrderItem` table. All the data in the column will be lost.
  - You are about to drop the column `refundedAmount` on the `OrderItem` table. All the data in the column will be lost.
  - You are about to drop the column `returnRequestedAt` on the `OrderItem` table. All the data in the column will be lost.
  - You are about to drop the column `returnWindowDays` on the `OrderItem` table. All the data in the column will be lost.
  - You are about to drop the column `isReplaceable` on the `Product` table. All the data in the column will be lost.
  - You are about to drop the column `isReturnable` on the `Product` table. All the data in the column will be lost.
  - You are about to drop the column `returnWindowDays` on the `Product` table. All the data in the column will be lost.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "OrderStatus_new" AS ENUM ('PENDING_PAYMENT', 'PAID', 'IN_PRODUCTION', 'READY_TO_SHIP', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REFUNDED', 'RTO');
ALTER TABLE "public"."Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus_new" USING ("status"::text::"OrderStatus_new");
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";
DROP TYPE "public"."OrderStatus_old";
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'PENDING_PAYMENT';
COMMIT;

-- AlterTable
ALTER TABLE "OrderItem" DROP COLUMN "isReplaceable",
DROP COLUMN "isReturnable",
DROP COLUMN "refundedAmount",
DROP COLUMN "returnRequestedAt",
DROP COLUMN "returnWindowDays";

-- AlterTable
ALTER TABLE "Product" DROP COLUMN "isReplaceable",
DROP COLUMN "isReturnable",
DROP COLUMN "returnWindowDays";
