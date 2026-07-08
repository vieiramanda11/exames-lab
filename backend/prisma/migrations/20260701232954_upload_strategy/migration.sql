-- CreateEnum
CREATE TYPE "ExtractorStrategy" AS ENUM ('ai', 'heuristic');

-- AlterTable
ALTER TABLE "Upload" ADD COLUMN     "strategy" "ExtractorStrategy" NOT NULL DEFAULT 'ai';
