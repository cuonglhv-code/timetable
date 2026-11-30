import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getAdminSeedsFromEnv } from '../../../scripts/seed-admin.js';

const ROOT = path.resolve(__dirname, '../../..');

const FORBIDDEN_LITERALS = ['Admin123!', 'admin123', 'Teacher123!'];

const AUDITED_FILES = [
  'scripts/seed-admin.js',
  'scripts/clear-all-data.js',
  'scripts/create-teachers.js',
  'scripts/seed-projects.js',
  'scripts/seed-demo-data.js',
  'DEPLOYMENT.md',
  'README.md',
  '.env.example',
];

describe('seed-admin security & credential hygiene', () => {
  it.each(AUDITED_FILES)(
    '%s contains no hard-coded default passwords',
    (relPath) => {
      const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      for (const literal of FORBIDDEN_LITERALS) {
        expect(content).not.toContain(literal);
      }
    },
  );

  it('throws when SEED_ADMIN_EMAIL or SEED_ADMIN_PASSWORD is missing or blank', () => {
    expect(() => getAdminSeedsFromEnv({})).toThrow(
      /SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD/,
    );
    expect(() =>
      getAdminSeedsFromEnv({ SEED_ADMIN_EMAIL: 'admin@example.com' }),
    ).toThrow(/SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD/);
    expect(() =>
      getAdminSeedsFromEnv({
        SEED_ADMIN_EMAIL: '  ',
        SEED_ADMIN_PASSWORD: 'secret',
      }),
    ).toThrow(/SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD/);
  });

  it('throws when only one half of the second admin pair is configured', () => {
    expect(() =>
      getAdminSeedsFromEnv({
        SEED_ADMIN_EMAIL: 'admin@example.com',
        SEED_ADMIN_PASSWORD: 'strong-password',
        SEED_ADMIN_2_EMAIL: 'admin2@example.com',
      }),
    ).toThrow(/SEED_ADMIN_2_EMAIL and SEED_ADMIN_2_PASSWORD/);
  });

  it('returns trimmed credentials from environment variables', () => {
    const admins = getAdminSeedsFromEnv({
      SEED_ADMIN_EMAIL: '  admin@example.com ',
      SEED_ADMIN_PASSWORD: ' strong-password ',
      SEED_ADMIN_NAME: ' Primary Admin ',
    });

    expect(admins).toEqual([
      {
        email: 'admin@example.com',
        password: 'strong-password',
        name: 'Primary Admin',
      },
    ]);
  });
});

