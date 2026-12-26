[简体中文](./README_ZH.md) | **English**

# manager-ui

Standalone React 19 and Ant Design 6 UI package maintained in FuyaoManager (`packages/manager-ui`). It contains general components, cards and table panels, tables, indicators, form/dialog helpers, top-bar header slots and tabs, anchored drawers and menus, reorder controls, theme utilities, motion primitives and styles extracted from robot-platform `libraries/ui` together with shared FuyaoManager UI components.

The package needs no platform session, device bridge or account context. Hosts supply theme variables, Ant Design `ConfigProvider` / `App` and their own i18n strings. Canonical maintenance happens here; consumers install a built versioned `.tgz` into their own `vendor/` directory so they build independently without this repository checkout.

## Installation

```bash
npm pack   # or: npm run pack -> dist/manager-ui-<version>.tgz
npm install /path/to/manager-ui-27.0.0.tgz
```

Peer dependencies: `react` `^19.0.0`, `react-dom` `^19.0.0`, `antd` `^6.0.0`. Optional peers: `fuyao-decorations` (only required by `CalendarIntervalEditor`) and `@ant-design/plots` (only required by `./charts` or `charts/PlatformChart`). Bundled runtime dependencies: `clsx`, `lucide-react`, `tyme4ts`, `@js-temporal/polyfill`.

## Usage

```tsx
import { ActionButton, Panel, StatusTag } from "manager-ui";
import "manager-ui/styles.css";

export function Example() {
  return (
    <Panel title="Status" tags={<StatusTag tone="success">Online</StatusTag>}>
      <ActionButton onClick={() => window.print()}>Print</ActionButton>
    </Panel>
  );
}
```

Components import their own styles (`../styles/*.css`) automatically, so importing a component or subpath also brings its CSS. Set `className="dark"` or `data-theme="dark"` on your root and use Ant Design `theme.darkAlgorithm` as in your host theme provider; token defaults in `manager-ui/styles.css` use low-specificity `:where(:root)` so host variables win. Pass translated strings via label props (for example `LoadingState` `label`, `LoadMore` `labels`, `ReorderHandle` `labels`, `VersionBadge` `tableTitle` / `popoverLabel`).

### Entries

- Root `"."` and category entries `"/buttons"`, `"/cards"`, `"/tables"`, `"/indicators"`, `"/forms"`, `"/operationbar"` (`StatusPopover`, `StatusCapsule`, `OperationBarItems`, `useToolbarScroll`, `useStatusCapsuleDensity`), `"/theme"` (`PlatformTheme`, `selectConfig`, `platformThemeVariables`) and `"/motion"` (`observeEntrances`, `surfaceMotion`, motion tokens and scroll fade helpers) (see `src/entries/`).
- `"/styles.css"` — aggregate of library base, platform surfaces, controls, status, panel, forms, feedback and scroll-fade styles. `PlatformTheme` starts the library entrance/surface motion engine and accepts `locale`, `modal`, `reducedMotion` and `extraVariables`.
- Deep subpaths for one-to-one source compatibility: `"./components/*"`, `"./layout/*"`, `"./motion/*"`, `"./operationbar/*"`, `"./theme/*"`, `"./charts/*"`, `"./core/*"`, `"./styles/*"`.
- CSS deep subpaths: `"./motion/*.css"`, `"./operationbar/*.css"`, `"./charts/*.css"`, `"./styles/*"`.

Host defaults injection: `UiDefaultsProvider` / `setUiDefaultsFallback` supply dictionary labels, icons, AI error formatter and `inlineDialogTitleSpace`/`dataTableRowMotion` defaults once at the host root; `CalendarI18nProvider` / `setCalendarI18nFallback` supply localized calendar labels. Also exported: `ProgressBar` (robot-platform update track style), `AiAction`, `ContentStatistics`, `ErrorBoundary`/`ErrorFallbackView`/`RouteErrorView`, and `StatusPopover` supports `placement="topLeft"` for popovers that open above a footer capsule.

Options on shared components (defaults preserve robot-platform behavior):

- `Panel` / `TablePanel`: `layout="classic"` renders the plain bordered card and sticky-heading list frame with `--panel-heading-block` measurement; `contentRef` exposes the table frame; `loadingLabel` localizes card loading.
- `DataTable`: `textWrap={false}` uses single-line `TableText` ellipsis with tooltip (default is wrapped cells); `loadMore`, `tableRef`, `scrollLabel`, `scrollFade` and opt-in `rowMotion` (invalidated through `TableMotionScopeContext`) are supported.
- `DataTable`, `TextTable` and the lightweight `DriverTable` share table styles. Columns with `dataIndex` cycle through ascending, descending and original order. Disable action columns with `sorter: false` or compare derived values with `sorter: (a, b) => a.value - b.value`. For server pagination in `DataTable` and `TextTable`, enable `manualSorting`, set `sorter: true` only on supported fields and request the sorted result in `onChange`.
- Import `ProgressiveBlur` from `manager-ui/cards`. Set `edge="top"` or `edge="bottom"` and use `className` to set the bounds, `--progressive-blur-color`, `--progressive-blur-tint` and `--progressive-blur-opacity`. Set opacity to 0 when the scroller reaches that edge.
- `manager-ui/motion` exports `LoginAurora`, `LoginHeading`, `LoginCaption` and `createLoginWaveEngine`. Hosts set `moving` on the background and text, pass their existing `distortion-waves` implementation to the engine, exclude private fields and trigger playback after authentication succeeds. Static pages can use `mountAurora` for the same canvas playback.
- `ActionButton`: `blockMode="aria"` keeps blocked actions focusable with `aria-disabled` and swallows clicks (default `"disable"` uses native `disabled` inside a focusable hint); `onTrigger` runs before `onClick` on allowed clicks.
- Extracted components: `LoadMore`, `HeaderSlots` (`PageHeaderProvider`, `usePageHeader`, `usePageHeaderContent`, `PageTabs`, `ViewSwitchLabel`), `VersionPopover`, `VersionBadge`, `useReorder` / `ReorderHandle` / `ReorderFeedback`, `AnchoredDrawer` / `drawerButtonOrigin`, `AnchoredMenu`, `useAnchoredPickerMotion`.

## Develop, test, pack

Requires Node `>=22.13.0`.

```bash
npm install
npm run build   # tsc to dist/ + .js relative import fix + CSS copy
npm test        # build + vitest (jsdom component tests and boundary checks)
npm run pack    # clean build and versioned dist/manager-ui-<version>.tgz
```

`devDependencies` references `fuyao-decorations` from `../../frontend/vendor/fuyao-decorations-27.3.0.tgz` inside FuyaoManager. If you move this directory into its own standalone GitHub repository, point that devDependency at a local `FuyaoDecorations` release tarball (or published package) before running `npm install`. Runtime consumers provide `fuyao-decorations` from their own `vendor/` tgz.

## Consuming from a host repository

1. Run `npm run ui:sync -- --bump` at the FuyaoManager root to update the archive and the public page’s aurora scripts. Append `--platform <checkout>` to sync both hosts. Run `npm run ui:check` to verify the archive and scripts.
2. Hosts declare `"manager-ui": "file:vendor/manager-ui-<version>.tgz"` (FuyaoManager `frontend/package.json`) or `"file:../vendor/manager-ui-<version>.tgz"` (robot-platform `frontend/package.json`) and run `npm install`.
3. Never overwrite a tarball already placed in a consumer `vendor/` under the same version; bump the package patch version via the sync script so npm never serves a stale `file:` cache.

## Provenance and license

See [NOTICE.md](./NOTICE.md) and [licenses/](./licenses/) for upstream sources and third-party licenses. Package metadata uses `"license": "UNLICENSED"` and `"private": true` to prevent accidental npm registry publication; choose the repository license before publishing to GitHub. Icons shipped by hosts (Kubai, Simple Icons) and device-specific host layout shells are not part of this package.
