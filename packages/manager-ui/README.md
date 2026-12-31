[简体中文](./README_ZH.md) | **English**

# manager-ui

Standalone React 19 and Ant Design 6 UI package maintained in FuyaoManager (`packages/manager-ui`). It contains general components, cards and table panels, tables, indicators, form/dialog helpers, top-bar header slots and tabs, anchored drawers and menus, reorder controls, theme utilities, motion primitives and styles extracted from robot-platform `libraries/ui` together with shared FuyaoManager UI components.

The package needs no platform session, device bridge or account context. Hosts supply theme variables, Ant Design `ConfigProvider` / `App` and their own i18n strings. Source lives here. External projects use the npm archive distributed through [GitHub Releases](https://github.com/skyrocketingHong/FuyaoManager/releases).

## Overlay scrollbars

Import `manager-ui/styles/scroll-fade.css` and set `--ui-scrollbars: overlay` on the root before calling `observeScrollFade(root)`. Scrolling stays native. The overlay follows measured browser behavior. Exclude custom regions with `data-scroll-native`. Leave 16px at the trailing edge of interactive lists to keep buttons clear.

Use `data-scroll-group` for group names shown during drag. Set `data-scroll-landmark` and `data-scroll-preview` to a heading and its first line. Optional `data-scroll-section` marks only the first occurrence of each section name. Supply only displayable text. Call the returned cleanup function on unmount.

## Console skins

Choose Business, Technology or Liquid Glass with `SkinPicker` from `manager-ui/forms`. Pass `platformThemeVariables(mode, accent, skin, contentTint, effects)` to `PlatformTheme`. Business (`standard`) supports light and dark. Technology (`navy-tech`) always uses dark mode. The host locks the mode and remembers the Business preference. Use the same variables in `controlTheme` and scoped previews. The provider sets the root `.dark` class, color scheme and `data-ui-skin`. Isolated documents must validate the complete snapshot with `moduleThemeVariables` and apply the resolved skin locally. Only built-in IDs, six-digit colors and bounded motion and material settings cross the theme channel. Product preferences and permissions stay with the host.

Liquid Glass (`liquid-glass`) supports system, light and dark modes. Clear, Feather, Frosted, Thick and Vivid presets keep the chosen tint, background and motion settings. Adjust light and dark materials separately and compare them side by side or against saved values. Apply commits the material edit. In a brand or display editor, apply the material first, then save the enclosing form.

The sidebar and toolbar each share one glass surface across their controls. Alignment, type weight and spacing group text, readings and charts. Sticky headings keep an opaque backing. Movable workspace cards and popups retain a highlighted rim. While dragging a slider, its value and track follow the input immediately. Only the visible thumb stretches and settles. Increased contrast or reduced transparency switches to solid surfaces. See [Douasa’s Liquid Glass article](https://x.com/i/article/2136811064540925952).

Glasswork displaces the edges of eligible surfaces. Chromium prefers SVG. Other browsers can use WebGL over a procedural scene. CSS glass and opaque surfaces provide fallbacks. Only the shell draws the full-screen scene. Cards and device pages never sample the parent window, video, maps or measurements. Static, Light, Standard and Enhanced control ambient motion, refraction and pointer highlights. Reduced transparency, forced colors and control pauses take precedence.

Import `GlassSettings` from `manager-ui/forms`. Supply `normalizeGlass(saved)` as `value` along with `mode`, `accent`, `effects` and `onApply`. Throw or reject on a failed write to retain the draft. Supply translations via `label`. Pass the saved `GlassProfile` as the sixth argument to `platformThemeVariables`. Import `manager-ui/styles/surface-geometry.css`. Keep one document theme and use `SkinScope` for local previews. See [NOTICE](NOTICE.md) for attribution.

The optional `accent` and `onAccentChange` props on `SkinPicker` enable Ice Blue, Teal, Ocean Blue, Jade, Aurora Cyan, Violet, Amber, Silver and a custom color. Store it separately from the Business accent. `ThemeRail` from `manager-ui/operationbar` draws the responsive circuit under the top bar. Set `data-signals-paused` on the shell during control. Reduced motion leaves a static line. Business colors live in `src/theme/skins/standard/`. Technology colors, controls, charts, rail, surfaces and animation live in `src/theme/skins/navy-tech/`. See [third-party notices](NOTICE.md).

Mount `TechnologyBackdrop` from `manager-ui/theme` once in the shell. `LoginSurface` includes it automatically. Cards and drivers only consume theme variables. Choose `static`, `light`, `standard` (default) or `enhanced` for `effects`. The login copy contains blank field outlines. Live refraction works without the copy. `ProgressBar` supports `line`, `circle` and `dashboard` types. Unknown values stay indeterminate.

Place `<PlatformMasthead title={name} />` from `manager-ui/operationbar` in a separate row above the toolbar. Use `variant="display"` on presentation screens. The title stays centered as its decorative wings narrow first. Set the minimum row height with `--platform-title-height` and supply the measured height of both rows through `--topbar-region-height` for workspace and popover clearance.

Pass optional `start`, `end` and a two-line `caption={[date, lunar]}` for symmetric side tracks. Size their contents with `--masthead-content-height`. Use a compact start icon at container widths up to 900px. The caption hides at 800px and the end slot at 560px.

Toolbar `StatusCapsule` and `StatusPopover` share rounded ends and continuous panel joints. Use `ui-capsule-action`, `ui-capsule-choice`, `ui-capsule-range` and `ui-capsule-live` for inline buttons, selectors, ranges and activity text. Static retains the measured progress arc. Subtle adds short feedback, Standard adds progress tracing and hover light, and Enhanced adds a slow end-cap glow. The top-right pause control affects seasonal and holiday decorations only.

## Shared controls

Import named controls from the package root or `manager-ui/components/Controls`. Forms, pickers, tabs and dialogs retain Ant Design types, static members and focus behavior under `PlatformTheme` or the isolated document’s `controlTheme`. `Button` uses `ActionButton`. Use `PressTarget` for native drag handles or calendar cells and `NativeField` only for file or date inputs.

Use `Panel layout="overlay"` above media or maps. Pass `open`, `toggle` and `label` in `disclosure`, with status in `tags` and controls in `actions`. Pass authorized, ordered display values to `EventList`. `ProgressBar` takes a percentage from 0 to 100. Omit it for indeterminate progress. Use `ui-immersive`, `ui-overlay-tools` and `ui-readings` for the immersive palette, tools and measurement grid.

The control groups stylesheet includes scoped variants for measured sliders, calendar grids, category and detail rows, inline actions and transparent hit areas. Use the overlay stylesheet for large touch controls over imagery. Static login themes embed the shared `styles/login-controls.css` fragments during synchronization so they remain usable without external styles or a runtime connection.

Set `DriverTable.pageSize` for a complete local list to sort before pagination. For server paging pass only the current rows, disable client sorting and use a controlled `Pagination`.

## Installation

Download `manager-ui-Y.M.P.tgz` and `SHA256SUMS` from the same `manager-ui-vY.M.P` release. In their directory, replace `Y.M.P` with the selected version and verify the checksum before installation.

```bash
shasum -a 256 -c SHA256SUMS && npm install ./manager-ui-Y.M.P.tgz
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

Components import their own styles (`../styles/*.css`) automatically, so importing a component or subpath also brings its CSS. Set `className="dark"` or `.dark` on your root and use Ant Design `theme.darkAlgorithm` as in your host theme provider; token defaults in `manager-ui/styles.css` use low-specificity `:where(:root)` so host variables win. Pass translated strings via label props (for example `LoadingState` `label`, `LoadMore` `labels`, `ReorderHandle` `labels`, `VersionBadge` `tableTitle` / `popoverLabel`).

### Pending content

Use `<LoadingState variant="section" skeleton="table" columns={4} />` only while the first request is pending. Keep known labels and controls outside the placeholder. Keep usable rows during refresh and render empty, failure and retry states separately. Without `skeleton`, the original spinner remains available.

`PageLoading` and `CardLoading` accept the same layouts. Choose `facts`, `form`, `cards`, `table`, a single `LoadingShape`, or rows such as `skeleton={[["avatar", "text"], ["short"]]}`. Motion defaults to `shimmer`. The other choices are `pulse`, `wave` and `still`. Reduced motion and static themes disable animation. Supply a translated `label` for the status announcement.

### Animated numbers

Import `AnimatedNumber`, `AnimatedNumberProps` and `NumberEffect` from `manager-ui/motion` or `manager-ui`. The component imports its CSS and inherits the surrounding font and color. Keep it mounted and update the numeric `value`. Supply an existing `Intl.NumberFormat` instance or pass `locale` and a `format` options object.

```tsx
import { AnimatedNumber } from "manager-ui/motion";

const price = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });

export function Balance({ amount }: { amount: number }) {
  return <AnimatedNumber value={amount} format={price} effect="odometer" />;
}
```

| `effect` | Use for | Behavior |
| --- | --- | --- |
| `odometer` (default) | Balances and live totals | Only changed digits roll, up for increases and down for decreases. |
| `count-up` | Reports and statistics | Counts from zero on mount and from the current value on updates. Use `onValueFrame` to synchronize a bar or ring. |
| `slide` | Quantities and related totals | Update both values together. Set the CSS variable `--number-slide-height` to match the control's inner height. |
| `pop` | Likes and votes | Pass a decorative `icon` and enable `popIcon` for local taps. Remote updates pulse the number alone by default. |
| `blur-morph` | Compact notation and unit changes | Try `locale="zh-CN" format={{ notation: "compact" }}` when crossing 10,000. |
| `flip` | Clocks and countdowns | Update once per second in the host. Use `format={{ minimumIntegerDigits: 2 }}` for minutes and seconds with a static colon between them. |
| `none` | Dense lists and high-frequency values | Displays tabular digits without animation. |

For a wall clock, give each hour, minute and second pair `effect="flip" className="manager-clock" aria-live="off"`. Each digit uses the active skin and light or dark palette. A flip takes 320 ms. Other flip counters keep their original surfaces and 560 ms timing.

Only `count-up` animates on mount. Reduced motion, forced colors, hidden tabs and offscreen updates settle immediately. The copyable and accessible text always contains the formatted target. Animated values default to `aria-live="polite"`. For countdowns use `"off"` and announce milestones in the host. The default for `none` is `"off"`.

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
- Import `ProgressiveBlur` from `manager-ui/cards`. Set `edge="top"` or `edge="bottom"` and use `className` to set the bounds, `--progressive-blur-color`, `--progressive-blur-tint` and `--progressive-blur-opacity`. Set opacity to 0 when the scroller reaches that edge. In a `.sidebar-panel`, place both overlays after the scroller inside `.sidebar-scroll`. The scroller’s `data-scroll-fade-top` and `data-scroll-fade-bottom` flags control the two blur bands independently. The package aligns the dividers on `.sidebar-actions` and `.sidebar-foot`. The host controls the sidebar backdrop separately.
- Import `useDecorationMotion({ available, paused })` from `manager-ui/motion` and load `manager-ui/motion/decoration.css`. Spread `stageProps` on both planes and bind `stageRef` to the foreground. Check `isPaused()` before forwarding input and pass `effectsPaused` to renderers. Manual pauses wait for the fade. Loss of availability suspends immediately. Load `manager-ui/styles/decoration-surfaces.css` to show the backdrop through ordinary cards and tables while preserving text, fixed cells, dialogs and specialized panels.
- Import `manager-ui/motion/login.css` and use `LoginSurface`, `LoginTitle`, `LoginMotionToggle`, `LoginCarousel` and `LoginSubmitStatus` for shared aurora, whole-block text, slide timing, feedback and waves. Connect the existing `distortion-waves` 0.1.0 renderer with `createLoginTransition(createLoginWaveEngine(waves), sourceSelector, destinationSelector)`. For passkeys, call `useLoginWave` and invoke the synchronous preparation’s returned callback only after success. Persistent shells use `useLoginTransition` and `useLoginButton`. Start `prepare` alongside authentication. On success, await its result before displaying the next screen. On failure, pass the result to `discard`. The host owns authentication and marks private areas with `data-wave-private`. The destination stays live. Static pages can call `mountAurora`.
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

The package has its own stable Build Number in `manager-ui/package.json`. The minor field selects the train letter (0 = A, 25 = Z, 26 = AA). A patch advances the serial. A new minor starts at 1. A new year also advances the numeric generation. The first numbered release is `27.2.6 (1C1)`. Older archives keep their original contents.

1. Run `npm run frontend:install` at the FuyaoManager root. The console installs `file:../packages/manager-ui/dist/manager-ui-<version>.tgz` built from this checkout. Keep generated archives out of Git.
2. After editing shared components, run `npm run ui:sync -- --bump` to synchronize the package version, console dependency and public aurora scripts. Run `npm run frontend:install` again. CI publishes the archive tested by the console and a SHA-256 manifest for each new version. Existing releases are immutable.
3. Robot platform retains offline installation. After publication, run `npm run ui:sync -- --platform <checkout>` separately to download and verify the release asset, store it in the target `vendor/` and update its frontend dependency. Reinstall dependencies in that checkout. Keep the `libraries/ui` forwarding layer.

## Provenance and license

See [NOTICE.md](./NOTICE.md) and [licenses/](./licenses/) for upstream sources and third-party licenses. Package metadata uses `"license": "UNLICENSED"` and `"private": true` to prevent accidental npm registry publication. Icons shipped by hosts (Kubai, Simple Icons) and device-specific host layout shells are not part of this package.

## Local skins and control ownership

Import `PlatformTheme`, `SkinScope`, `platformThemeVariables` and `skinDefinition` from `manager-ui/theme`. Use one PlatformTheme per document. For comparisons or independent displays use `<SkinScope mode="light" variables={platformThemeVariables("light", accent, skin, null, effects)}>…</SkinScope>`. Popups belong to the trigger scope. Local previews never write user preferences. Use fixedMode, accents and effects from the edited skin to show settings.

Controls own keyboard, focus and interaction semantics. The closest skin supplies materials and motion. Register visual exports in `theme/families.ts` and add catalog examples. Run `npm run ui:test` for exports and nesting. Review overlays, narrow layouts, contrast, reduced motion and forced colors visually.
Use `DeviceFacts` or `dl.ui-facts` with a `div` around each `dt` and `dd`. Groups switch to two and three columns at 22rem and 36rem. Use `ui-pairs` to cap at two and `ui-full` for full rows. Use `ui-fields` for forms, `ui-sections` for unboxed groups, and `ui-equal-card` for equal-height panels. Use `ui-footer` with optional `ui-leading` and `ui-row-actions` for actions. Set `className="ui-number"` on numeric columns.

Clock cells follow the active skin. Visible flip and odometer readings reuse digit nodes and the document animation timeline. Offscreen readings settle immediately. Chart updates preserve gaps and skip unchanged series.
