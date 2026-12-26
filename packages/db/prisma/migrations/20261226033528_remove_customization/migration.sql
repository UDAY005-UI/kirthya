/*
  Warnings:

  - You are about to drop the column `customizationId` on the `CartItem` table. All the data in the column will be lost.
  - You are about to drop the column `customizationFee` on the `OrderItem` table. All the data in the column will be lost.
  - You are about to drop the column `customizationId` on the `OrderItem` table. All the data in the column will be lost.
  - You are about to drop the column `customizationFee` on the `Product` table. All the data in the column will be lost.
  - You are about to drop the `CustomizationRequest` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "CartItem" DROP CONSTRAINT "CartItem_customizationId_fkey";

-- DropForeignKey
ALTER TABLE "CustomizationRequest" DROP CONSTRAINT "CustomizationRequest_productId_fkey";

-- DropForeignKey
ALTER TABLE "CustomizationRequest" DROP CONSTRAINT "CustomizationRequest_userId_fkey";

-- DropForeignKey
ALTER TABLE "OrderItem" DROP CONSTRAINT "OrderItem_customizationId_fkey";

-- DropIndex
DROP INDEX "CartItem_customizationId_key";

-- AlterTable
ALTER TABLE "CartItem" DROP COLUMN "customizationId";

-- AlterTable
ALTER TABLE "OrderItem" DROP COLUMN "customizationFee",
DROP COLUMN "customizationId";

-- AlterTable
ALTER TABLE "Product" DROP COLUMN "customizationFee";

-- DropTable
DROP TABLE "CustomizationRequest";

-- DropEnum
DROP TYPE "CustomizationStatus";
