import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
function npm(args, env = process.env) {
  const child = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
  });
  if (child.status !== 0) {
    process.exit(child.status ?? 1);
  }
}

// This preview has a dedicated database. Never migrate from another branch or Production.
if (process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'preview' &&
    process.env.VERCEL_GIT_COMMIT_REF === 'feat/skeuo-accounts') {
  const runtimeUrl = process.env.DATABASE_URL;
  const migrationUrl = process.env.DATABASE_URL_UNPOOLED ?? runtimeUrl;
  const isNeon = (value) => {
    if (!value) return false;
    try {
      const url = new URL(value);
      return url.protocol === 'postgresql:' &&
        url.hostname.endsWith('.neon.tech') && url.searchParams.get('sslmode') === 'require';
    } catch {
      return false;
    }
  };
  if (!isNeon(runtimeUrl) || !isNeon(migrationUrl)) {
    console.error('Skeuo Accounts Preview needs its dedicated TLS Neon connection.');
    process.exit(1);
  }
  npm(['run','db:migrate'], { ...process.env, DATABASE_MIGRATION_URL: migrationUrl });
}

npm(['exec','--','tsc','-p','apps/api/tsconfig.hosted.json']);
npm(['run','build','-w','apps/video']);
