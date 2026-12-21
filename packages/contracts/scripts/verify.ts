/** Reads deployments.json and runs `hardhat verify` on Base Sepolia (SPEC §6.4 step 1). */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync(new URL('../deployments.json', import.meta.url), 'utf8')) as {
  address: string;
  chainId: number;
};
const admin = process.env.PLATFORM_ADMIN_ADDRESS;
if (d.chainId !== 84532 || !admin)
  throw new Error('deployments.json must be for 84532 and PLATFORM_ADMIN_ADDRESS must be set');
execFileSync(
  'pnpm',
  ['exec', 'hardhat', 'verify', '--network', 'baseSepolia', d.address, '86400', admin],
  { stdio: 'inherit', shell: process.platform === 'win32' },
);
