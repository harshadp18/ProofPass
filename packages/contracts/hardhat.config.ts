import { defineConfig } from 'hardhat/config';
import hardhatToolboxViem from '@nomicfoundation/hardhat-toolbox-viem';
import { configVariable } from 'hardhat/config';

export default defineConfig({
  plugins: [hardhatToolboxViem],

  solidity: {
    version: '0.8.28',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      evmVersion: 'cancun',
    },
  },

  networks: {
    hardhatMainnet: {
      type: 'edr-simulated',
      chainType: 'l1',
    },

    baseSepolia: {
      type: 'http',
      chainType: 'op',
      chainId: 84532,
      url: configVariable('RPC_URL_PRIMARY'),
      accounts: [configVariable('DEPLOYER_PRIVATE_KEY')],
    },
  },

  verify: {
    etherscan: {
      apiKey: configVariable('ETHERSCAN_API_KEY'),
    },
  },
});