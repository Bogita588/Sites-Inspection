module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'features-may-only-use-other-feature-public-interfaces',
      severity: 'error',
      comment:
        'One rule for every feature, present and future. A feature may import another feature only through its index.ts.',
      from: { path: '^src/features/([^/]+)/' },
      to: {
        path: '^src/features/',
        pathNot: ['^src/features/$1/', '^src/features/[^/]+/index\\.ts$'],
      },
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
