**English** | [简体中文](./UI_REFERENCE_ZH.md)

# Console design and implementation references

Use the [Management Console UI and Interaction Guide](./ADMIN_UI_GUIDE.md) for shared design rules. This reference describes the FuyaoManager implementation, its sources, and its project-specific choices.

When a confirmed change to layout, tokens, component usage, interaction, accessibility, or browser compatibility applies across projects, update or add the matching rule in both language editions of the guide in the same change. Keep the headings, requirements, examples, and links aligned. Record FuyaoManager-specific decisions and exceptions here.

The sidebar saves a choice of 208px expanded or 52px icon rail per browser. A previously hidden sidebar opens as an icon rail. The brand, current site, fixed links, independently scrolling groups and footer appear in that order. The site heading has a globe and the overview link has a dashboard icon. Four-, five-, and six-character Chinese group headings in the rail break as 2+2, 2+3, and 3+3. The icons center on the 26px line in both modes. Navigation rows are 40px high, or 44px on coarse pointers. The signed-in account stays in the footer and opens upward. Enable temporary hover expansion in Platform settings. Below 992px the same navigation becomes an expanded top panel or a left icon rail. The current link has `aria-current` and a heavier label. A 200ms highlight tracks changes within its group.

The left side of the top bar starts with the sidebar toggle, then shows scope, views, filters and actions. The version stays fixed at the far right and opens details for the current page, frontend version, backend version and commit. The overlay opens from its capsule in 420ms and returns in 300ms, reverses from the current frame, and restores focus on Escape. At 720px and above the bar stays on one row with independently scrolling page tools. At smaller widths the tools wrap. The shell stays mounted across routes. Only the desktop workspace fades between paths, with 100ms out and 200ms in. Narrow views, temporary sidebar expansion, query-only changes, replace navigations, reduced motion and browsers without View Transition switch instantly. The sign-in and passkey aurora loops every 7.2 seconds, supports pause and respects reduced motion.

Ant Design tokens and CSS variables share the console's theme, with motion durations of 100, 200 and 300 ms (`--motion-fast`, `--motion-mid`, `--motion-slow`); the top bar version popover uses its own 420ms entrance and 300ms exit. Tags, ordinary controls and large floating surfaces use 6px, 12px and 20px radius tokens. Cards, list frames and overlays use continuous corners where supported, with circular arcs as the fallback. Inputs and selects are 34px high from 992px and keep 44px below that. Panel borders and surface colors set the hierarchy. Forms and records can use 8:4 or 6:6 columns in wide containers and follow natural document flow on narrow ones; form grids have at most two columns with a 20px gap. Standalone lists use `TablePanel` and `DataTable`. The list content supplies one outer frame. The table owns columns, scrolling and headers, and places dividers between data rows. Long values can wrap. Tables that scroll horizontally expose a named, keyboard-focusable region. The workspace and table content areas fade only at an edge that hides content, ease back at the end of a scroll, update instantly under reduced motion and drop the fade under forced colors. Status tags carry five semantics (success, warning, danger, info and neutral) with colors independent of the accent; the tint and border mix into the surface behind them. Tags wrap, and stay on one line inside table cells. Loading states announce "Loading" by default. Versions and identifiers use monospace text. Field labels and the consequences of destructive actions stay visible. Platform settings offer a personal content background: 90% of the theme background mixed with 10% of the chosen color.

Paths identify primary pages and site scopes. Query parameters identify tabs and shareable filters. New subviews update the address through `PageTabs` and `usePageQuery`. Back, forward, reload and login restore the selected view. The UI keeps draft confirmations, one-time actions and bulk selections in local state. In-app navigation is protected by the react-router blocker; signing out first asks the active draft guards through `lib/editing/leaveGuard` and clears the session only once leaving is confirmed. Article editing and tables retain their existing components and styles. Categories, tags and media use `?tab=`, with redirects for previous links.

Each route slot is wrapped by `PageBoundary`. A page that fails to render reports the error inside the workspace with a retry, while the sidebar, operation bar and session stay mounted; the failure clears when the location changes.

The built-in Snowfall effect starts when the first enabled, available schedule rule matches the browser's local clock. Platform settings provide the ordering, enable switch and rule editor. The top bar pauses and resumes the effect without changing the rules. Snow is decorative, does not receive input, and is suppressed while editing a post, in reduced motion or forced colors. A separate browser storage key keeps schedules available after an application rollback.

`lib/time/temporal.ts` initializes `globalThis.Temporal` before the app starts. Browsers with native support use their own implementation. Other browsers load the bundled polyfill. Date validation, sorting, UTC timestamps, localized display and scheduling use Temporal. Day.js adapts values at the Ant Design picker boundary. Existing display format patterns and date preferences remain compatible.

## Component selection and usage

The entry point uses `StyleProvider layer` for CSS cascade order. `AppearanceProvider` supplies the same palette to `ConfigProvider` and CSS variables. Ant Design `App` provides feedback and confirmation in the active theme. The Ant Design radius tokens are 4, 8 and 12px, and shared surface contours use 6, 12 and 20px. Text, primary fills, selection and focus use separate semantic roles. Status colors are independent of the accent. An overflowing operation bar exposes a named, focusable scroll region. Reduced transparency and forced colors use a solid surface.

Button groups use `--control-gap` (8px), read-only tag groups use `--tag-gap` (4px), and compact panel headers wrap with a 4px row gap. Album and schedule tables keep the reorder handle in the fixed leading column.

| Use case | Component usage |
| --- | --- |
| Page filters, tabs and actions | Call `usePageHeader({ leading, content, actions }, enabled)` unconditionally. Use `PageTabs` with `usePageQuery`. For a standalone page, use the hook's return value to determine whether to render local controls |
| Information, forms and loading | `Panel` provides a heading, status, actions and section loading. Use Ant Design `Form.Item`, `Input` and `Select` for fields. Use `PageLoading` for the initial page load. Keep loaded data and selection for the same authorized scope and query during refresh |
| Compare records by common fields | `TablePanel` owns the heading, actions and outer frame. `DataTable` owns the header and columns. Use a stable business ID for `rowKey` and sort before server-side pagination. Records nested under a parent that share the columns use tree `children` (friend groups, cities and places); a group row only summarizes. Batched lists load the next batch when scrolled to the end, and the footer keeps one height following the `Listy` infinite-loading example of Ant Design: a `Spin` while loading, otherwise a secondary hint |
| Browse and edit a flat list | Social links use Ant Design `Listy`, with stable draft row keys so input and focus survive edits. Use `DataTable` for record comparison |
| Results and destructive confirmation | `useFeedback()` routes brief results to `Message`, and errors or persistent results to `Notification`. Use an ID to update the same operation. State the object, impact and reversibility of destructive actions, and use `useConfirmDialog` to focus Cancel by default |
| Status, readings and machine identifiers | Use `StatusTag` for labelled states, `NumericReadout` for readings and missing values, and `VersionText` or `VersionBadge` for versions and identifiers. Use `VersionPopover` for the persistent version control in the operation bar |
| Functional icons | Use `<Icon name="refreshCw" size={16} />` from `components/icons/Icon`. The owning control supplies the accessible name. The MIT-licensed Kubai Line v2.1.0 outline uses one inherited color. When the pointer enters the owning control, or the control is activated, the Kubai Line motion engine plays the glyph’s own effect on its layers (turn, draw, bounce and so on) and returns to rest; touch and pen play on activation only, and reduced motion keeps the static outline |

The console renders Kubai Line v2.1.0 outline layers and motion definitions from the MIT-licensed icon data; the table `components/icons/kubai/line-icons.ts` is generated from the same release’s `icons-line`. The motion engine `line-motion.js` is used under the Kubai Icons License, and CSS offsets are gone. Both notices ship at `/licenses/kubai-icons.txt` and `/licenses/kubai-icons-license.txt`. Ant Design maintains its internal semantic glyphs. Brand marks use Simple Icons and project assets.

Shared frontend dependencies follow the declaration baseline from robot-platform `12d9e487` and retain compatible version ranges.

| Dependency | Declaration baseline |
| --- | --- |
| Ant Design | `^6.7.2` |
| React and React DOM | `^19.2.8` |
| Simple Icons | `^16.36.0` |
| Vite and its React plugin | `^8.2.2`, `^6.0.2` |
| TypeScript and Node.js | `^5.9.3`, `>=22.13.0` |

## Source mapping

| robot-platform implementation | FuyaoManager implementation |
| --- | --- |
| `docs/架构规范/前端页面布局规范.md` (`b1db1edd`) and `libraries/ui/styles/panel.css` | Responsive 12-column grid, ordinary panels and standalone lists in `styles/pages.css` |
| `frontend/components/platform/sidebar/SideMenu.tsx` and `frontend/styles/sidebar/sidebar.css` (`68c35993`) | `Sidebar`, `sidebarMode.ts` and `styles/sidebar/sidebar.css`: two sidebar modes, fixed icon axis and the active indicator |
| `frontend/lib/workspaceNavigation.ts`, commit `4d5a679e` | Page-owned and validated query parameters in `lib/navigation/query.ts` |
| `modules/frontend-updates/ui/src/PlatformComponentsPage.tsx`, commit `c838b03f` | Shared maintenance tables for application and GitHub theme updates, organized by product version |
| `frontend/components/platform/operationbar/TopBar.tsx`, `useToolbarScroll.ts` and `libraries/ui/operationbar/operationbar.css` | `TopBar`, `useToolbarScroll` and `styles/statusbar/statusbar.css`: the single-row operation bar; `PlatformVersion` opens the running service version and commit |
| `libraries/ui/ProgressiveBlur.tsx` and `libraries/ui/styles/progressive-blur.css` | `components/layout/ProgressiveBlur.tsx` and `styles/shell.css`: layered blur on the operation bar and the window bottom edge, solid fallback |
| `libraries/ui-sdk/src/scrollFade.ts` and `scroll-fade.css` | `lib/ui/scrollFade.ts` for scroll-edge detection, which shows and hides the bottom blur |
| `libraries/ui-sdk/src/status.css` and `loading.css` | Status tag and loading state specs in `styles/base.css` |
| `libraries/ui/styles/base.css` and `controls.css` | Interface heading scale, button press feedback and the ActionButton hint in `styles/base.css` and `styles/pages.css` |
| `libraries/ui/styles/forms.css` and `stage.css` | Desktop control density and the two-column form grid in `styles/pages.css`; the page change transition in `lib/navigation/pageTransition.ts` and `styles/shell.css` |
| `libraries/ui/operationbar/StatusPopover.tsx` and `pillMotion.ts` (`a99193ee`, `f5f1b9ae`) | The top bar `VersionPopover` translates and scales between the capsule and the details |
| `libraries/ui/styles/panel.css` and `surface-geometry.css` (`d3e4e8ff`, `a99193ee`) | Shared list frame, row dividers and radius tokens |
| `modules/login/ui/src/LoginAurora.tsx`, `LoginSurface.tsx` and `login.css` (`b336dd75`) | The aurora of the sign-in and passkey pages: `AuthAurora`, `lib/ui/aurora.ts` and `styles/base.css` |
| `libraries/platform-ui/components/AppearanceProvider.tsx` and `libraries/platform-ui/lib/appearance.ts` | `lib/theme`: browser-local light and dark modes, twelve accent presets, a custom color and a personal content background (`3ce49448`) |
| `modules/decoration.snow`, `PlatformBackground.tsx` (`303a00e6`), and `modules/frontend-appearance` (`2206b14a`) | Built-in `components/decoration` overlay with random six-way branched flakes, and `pages/appearance` schedule management |
| `.workspace-surface`, `.workspace` and `scroll-edge-blur` in `frontend/styles/shell.css` | Edge-to-edge scrolling in `styles/shell.css`: on desktop the scroll surface runs under the top bar to the window bottom, lists scroll with the content with their header pinned below the blur zone, and stretched editor panes reach the bottom edge |
| `libraries/core/temporal.ts` (`165a6512`) | `lib/time/temporal.ts`: global native Temporal with a bundled fallback from the same library. Polyfill and JSBI notices ship in `/licenses/` |
| `frontend/components/platform/sidebar/kubai/line.js` and `line-motion.js` | The Kubai Line renderer and motion engine in `components/icons/kubai/`; `Icon` binds hover and activation motion to the owning control on mount |

`App.tsx` and `lib/navigation` own page entry points. Pages live under `pages/`, one directory per route path, with their private controls, logic and styles next to the page. Tables, panels, version controls and operation-bar slots belong in `components/`. Relative imports point only at the same or a lower layer: `lib`, `components` and `pages` depend upwards in that order, the entry files are unrestricted, and a component that composes pages belongs in `pages/`. `tests/frontend/src/boundaries.test.ts` checks the import direction and that the page registry in `App.tsx` covers every navigation item. `withPageTransitions` turns the page change transition on once at the router entry (`main.tsx`), so no navigate call or link passes `viewTransition`; it applies to forward navigations that change the path and to the matching back and forward trips. The entry point uses `StyleProvider layer` to give shared styles and component tokens explicit cascade precedence. Site permissions, sessions, date preferences and static publishing follow FuyaoManager's own contracts.

## Adaptation boundary

The component and visual baseline comes from the robot platform's local `dev` at `12d9e487` (2026-11-28). The trigger keeps elliptical ends, and the version popover measures the placement resolved by Ant Design. Connecting shapes, pulses and progress rings serve the robot platform's device controls and status.

The HTTP registry follows domain ownership from `43f0f670`, `2b49c132` and `b5223cb8`, keeping shared runtime state in the same Go package and preserving the OpenAPI contract. The robot platform's account presets and workspace archive fallback in `bd11ea24` and `12d9e487` depend on its workspace and package model. FuyaoManager controls access through platform roles, site memberships and workspace capabilities. See [Architecture](../README.md#architecture) for responsibilities and data flow.

Devices, drivers, cockpit and monitoring workbenches belong to the robot platform. FuyaoManager registers snowfall as a bundled effect in the console and uses scoped CSS for the overlay. Build previews open separately with a full-height, origin-isolated iframe. A temporary connection failure preserves its contents and shows a reconnecting notice. The preview closes when the probe confirms that access or the lease has ended. The sidebar keeps native link behavior and draft protection on both wide and narrow screens. Edge-to-edge scrolling reuses the scroll surface and edge blur of the robot platform; lists open no vertical scroll container of their own, and tables with `scroll.x` keep the inner horizontal viewport of Ant Design.
