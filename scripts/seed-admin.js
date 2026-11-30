import { PrismaClient } from '../src/generated/prisma/index.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load environment variables manually if they are not loaded (for local CLI executions)
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach((line) => {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*["']?([^"'\r\n#]+)["']?/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim();
    }
  });
}

function generateId() {
  return 'c' + crypto.randomBytes(16).toString('hex').slice(0, 24);
}

function createPrismaClient() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('[Error] DATABASE_URL is not defined in your environment or .env file.');
    process.exit(1);
  }

  const isPostgres = databaseUrl.startsWith('postgresql://') || databaseUrl.startsWith('postgres://');

  if (isPostgres) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 5,
    });
    const adapter = new PrismaPg(pool);
    return new PrismaClient({ adapter });
  }

  // Fallback to SQLite (better-sqlite3)
  const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
  return new PrismaClient({ adapter });
}

/** @param {Record<string, string | undefined>} [env] */
export function getAdminSeedsFromEnv(env = process.env) {
  const email = env.SEED_ADMIN_EMAIL?.trim();
  const password = env.SEED_ADMIN_PASSWORD?.trim();
  const name = env.SEED_ADMIN_NAME?.trim() || 'Jaxtina Admin';

  if (!email || !password) {
    throw new Error(
      'Missing required environment variables: SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set.',
    );
  }

  const admins = [{ email, password, name }];

  const secondEmail = env.SEED_ADMIN_2_EMAIL?.trim();
  const secondPassword = env.SEED_ADMIN_2_PASSWORD?.trim();
  const secondName = env.SEED_ADMIN_2_NAME?.trim() || 'System Admin';

  if (secondEmail || secondPassword) {
    if (!secondEmail || !secondPassword) {
      throw new Error(
        'Both SEED_ADMIN_2_EMAIL and SEED_ADMIN_2_PASSWORD must be set when configuring a second admin.',
      );
    }
    admins.push({ email: secondEmail, password: secondPassword, name: secondName });
  }

  return admins;
}

async function seedAdmin(prisma, email, password, name) {
  const hashedPassword = await bcrypt.hash(password, 10);
  
  try {
    const existing = await prisma.user.findUnique({
      where: { email },
    });
    
    if (existing) {
      console.log(`Admin account already exists: ${email}`);
      return;
    }
    
    await prisma.user.create({
      data: {
        id: generateId(),
        email,
        password: hashedPassword,
        name,
        role: 'CENTRAL_ADMIN',
        isActive: true,
      },
    });
    
    console.log(`Admin account "${name}" created successfully (${email}).`);
  } catch (error) {
    console.error(`Failed to create admin account "${name}":`, error.message);
  }
}

async function main() {
  const admins = getAdminSeedsFromEnv();
  console.log('[Seed] Connecting to database using Prisma Client & driver adapter...');
  const prisma = createPrismaClient();

  try {
    for (const admin of admins) {
      await seedAdmin(prisma, admin.email, admin.password, admin.name);
    }
  } catch (error) {
    console.error('[Seed Error] Critical error during seeding:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[Seed Error]', error.message);
    process.exit(1);
  });
}
