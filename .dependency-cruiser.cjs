// Boundaries between modules.
const MODULE = '^(apps/web/src|apps/worker/src|packages/vibed/src)/([^/]+)/';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-cross-module',
      comment: 'A module imports other modules only through packages/core; shared code and Vibed clients are open to all',
      severity: 'error',
      from: { path: MODULE },
      to: { path: MODULE, pathNot: ['^$1/$2/', '^apps/web/src/shared/', '^packages/vibed/src/'] },
    },
    {
      name: 'shared-is-a-leaf',
      comment: 'Shared web code and Vibed clients do not depend on modules',
      severity: 'error',
      from: { path: '^(apps/web/src/shared|packages/vibed/src)/' },
      to: { path: '^apps/', pathNot: '^apps/web/src/shared/' },
    },
    {
      name: 'contracts-are-leaves',
      comment: 'The contract does not depend on anything of ours',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { path: '^(apps/|packages/(?!core/))' },
    },
    {
      name: 'web-and-worker-are-separate',
      comment: 'Web and worker meet only in the database',
      severity: 'error',
      from: { path: '^apps/(web|worker)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-test-imports-in-src',
      comment: 'Production code does not import tests',
      severity: 'error',
      from: { path: '^(apps|packages)/', pathNot: '\\.test\\.tsx?$' },
      to: { path: '(^e2e/|\\.test\\.tsx?$)' },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)\\.next/' },
    tsPreCompilationDeps: true,
    // Workspace packages are found through the `exports` of their package.json.
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default', 'types'] },
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
