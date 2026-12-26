# Tests

Non-Go suites live here, organised by the directory of the code they cover:
`tests/frontend/src/pages/sites/[siteId]/releases/` tests the deployment workspace in
`frontend/src/pages/sites/[siteId]/releases/`. A suite that spans several
files sits next to their closest common directory. Fixtures shared across
suites live in `fixtures/`. Go tests and their `testdata/` stay next to the
package they test.

Run these commands from the repository root. The install step builds the
shared `manager-ui` package before installing the test dependencies in `frontend/`.

```bash
npm run frontend:install
npm --prefix frontend run check
npm --prefix frontend test -- --maxWorkers=2
```

`vite.config.ts` in `frontend/` sets the test root to this repository and
maps bare imports from files outside `frontend/` to its `node_modules`.
