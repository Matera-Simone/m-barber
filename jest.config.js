const nextJest = require('next/jest');

const createJestConfig = nextJest({ dir: './' });

/** @type {import('jest').Config} */
const customJestConfig = {
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  // I matcher di jest-dom servono solo ai test con "@jest-environment
  // jsdom" (i componenti React), ma importarli qui non ha effetto sugli
  // altri: sono estensioni di `expect`, innocue in ambiente node.
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
};

module.exports = createJestConfig(customJestConfig);
