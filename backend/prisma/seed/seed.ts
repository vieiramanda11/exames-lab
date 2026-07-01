import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  throw new Error('DATABASE_URL is not defined in the environment variables');
}

const adapter = new PrismaPg({ connectionString: DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  await prisma.exam.deleteMany();

  const exams = await prisma.exam.createMany({
    data: [
      { name: 'Hemograma', description: 'Complete blood count (placeholder).' },
      { name: 'Lipidograma', description: 'Lipid panel (placeholder).' },
    ],
  });

  console.log(exams);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
