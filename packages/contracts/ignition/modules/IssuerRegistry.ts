import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

/** Deploys IssuerRegistry(86400, PLATFORM_ADMIN_ADDRESS) (SPEC §6.4). */
export default buildModule('IssuerRegistryModule', (m) => {
  const initialDelay = m.getParameter('initialDelay', 86400);
  const admin = m.getParameter<string>('platformAdmin', process.env.PLATFORM_ADMIN_ADDRESS ?? '');
  const registry = m.contract('IssuerRegistry', [initialDelay, admin]);
  return { registry };
});
