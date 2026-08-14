import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  throw new Error('DATABASE_URL is not defined in the environment variables');
}

const adapter = new PrismaPg({ connectionString: DATABASE_URL });
const prisma = new PrismaClient({ adapter });

// Exam data is produced by uploading PDFs (POST /api/v1/uploads), not seeded.
// Users are created automatically on first login (Auth0). This script only
// verifies connectivity and reports current counts.
async function main() {
  const [users, uploads, reports, items] = await Promise.all([
    prisma.user.count(),
    prisma.upload.count(),
    prisma.examReport.count(),
    prisma.examItem.count(),
  ]);
  console.log({ users, uploads, reports, items });
  console.log('Nothing to seed — log in and upload a lab PDF to populate the database.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
