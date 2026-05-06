const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  const adminEmail = 'admin@example.com';
  const adminPass = 'Admin@123';

  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (existing) {
    console.log('Seed: admin user already exists');
    return;
  }

  const passwordHash = await bcrypt.hash(adminPass, 10);
  const admin = await prisma.user.create({
    data: {
      email: adminEmail,
      name: 'Admin',
      passwordHash,
      role: 'ADMIN',
    },
  });

  const memberPass = await bcrypt.hash('Member@123', 10);
  const member = await prisma.user.create({
    data: {
      email: 'member@example.com',
      name: 'Member User',
      passwordHash: memberPass,
      role: 'MEMBER',
    },
  });

  const project = await prisma.project.create({
    data: {
      name: 'Sample Project',
      description: 'Welcome to your first project',
      ownerId: admin.id,
      members: {
        create: [{ userId: admin.id }, { userId: member.id }],
      },
    },
  });

  await prisma.task.createMany({
    data: [
      {
        title: 'Set up repository',
        description: 'Initialize git and push to GitHub',
        status: 'DONE',
        priority: 'HIGH',
        projectId: project.id,
        creatorId: admin.id,
        assigneeId: admin.id,
      },
      {
        title: 'Design database schema',
        status: 'IN_PROGRESS',
        priority: 'MEDIUM',
        projectId: project.id,
        creatorId: admin.id,
        assigneeId: member.id,
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      },
      {
        title: 'Write API tests',
        status: 'TODO',
        priority: 'LOW',
        projectId: project.id,
        creatorId: admin.id,
        assigneeId: member.id,
        dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000), // overdue
      },
    ],
  });

  console.log('Seed complete:');
  console.log(`  Admin  -> ${adminEmail} / ${adminPass}`);
  console.log(`  Member -> member@example.com / Member@123`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
