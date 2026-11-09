module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'health-feature-may-only-use-other-feature-public-interfaces',
      severity: 'error',
      comment: 'When a new feature is added, add a corresponding rule for that feature; internal imports within a feature remain permitted.',
      from: { path: '^src/features/health/' },
      to: { path: '^src/features/(?!health/)', pathNot: '^src/features/[^/]+/index\\.ts$' },
    },
    {
      name: 'reference-counters-feature-may-only-use-other-feature-public-interfaces',
      severity: 'error',
      from: { path: '^src/features/reference-counters/' },
      to: { path: '^src/features/(?!reference-counters/)', pathNot: '^src/features/[^/]+/index\\.ts$' },
    },
    {
      name: 'audit-logs-feature-may-only-use-other-feature-public-interfaces',
      severity: 'error',
      from: { path: '^src/features/audit-logs/' },
      to: { path: '^src/features/(?!audit-logs/)', pathNot: '^src/features/[^/]+/index\\.ts$' },
    },
    {
      name: 'idempotency-feature-may-only-use-other-feature-public-interfaces',
      severity: 'error',
      from: { path: '^src/features/idempotency/' },
      to: { path: '^src/features/(?!idempotency/)', pathNot: '^src/features/[^/]+/index\\.ts$' },
    },
    { name: 'repositories-no-express', severity: 'error', from: { path: 'repository\\.ts$' }, to: { path: 'express' } },
    { name: 'services-no-express', severity: 'error', from: { path: 'service\\.ts$' }, to: { path: 'express' } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { extensions: ['.ts', '.js', '.json'] },
  },
};
