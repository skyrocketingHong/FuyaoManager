**English** | [简体中文](./UI_REFERENCE_ZH.md)

# Console design and implementation references

Use the [Management Console UI and Interaction Guide](./ADMIN_UI_GUIDE.md) for shared design rules. This reference describes the FuyaoManager implementation, its sources, and its project-specific choices.

When a confirmed change to layout, tokens, component usage, interaction, accessibility, or browser compatibility applies across projects, update or add the matching rule in both language editions of the guide in the same change. Keep the headings, requirements, examples, and links aligned. Record FuyaoManager-specific decisions and exceptions here.

FuyaoManager uses the robot platform's desktop shell: a sidebar with 208px expanded, 52px icon-rail and hidden modes, an operation bar and an independently scrolling workspace. The sidebar presents the brand, the site's name in a site scope, the fixed entry points, grouped navigation and footer, with 36px rows (44px for fingers), a 24px icon slot and a 20px glyph. The mode control, the fixed entries, the menu entries and the footer share one icon axis 26px from the left edge and one text axis. The platform scope shows no site counts; a site scope shows neither slug nor role. The icon rail is the expanded sidebar's first 52px: it hides only what lies right of the icon axis and shows group titles centered on up to two lines, so no entry moves. Every entry keeps its accessible name. Hovering the rail or focusing one of its controls floats the complete menu over the workspace on the same layout without moving the page; Escape dismisses it, and it returns once the pointer leaves or focus enters again. The hidden mode restores from the left end of the operation bar, which shows the brand mark while the rail is shown. The mode is saved per browser. Filters, tabs and primary actions sit in the operation bar. The version control on the right opens the running service version and commit; the arrowless bubble opens from the capsule in 420ms and returns in 300ms. Reversing continues from the current frame. Escape returns focus to the trigger. Reduced motion switches immediately. From a 720px container the operation bar is a single row: navigation on the left and the session controls on the right stay in place, and the page area between them (leading, filters, tabs and actions) scrolls sideways; a vertical wheel or trackpad scroll moves it, and the edge that still hides content fades. Below 720px it becomes two rows, with navigation and the session on the first and the page area wrapping on the second. Narrow screens use a navigation drawer. A page change cross-fades, with the outgoing page fading out over 100ms and the incoming one easing in over 200ms; a change that only touches tabs or filters, a replace navigation, reduced motion or a browser without the View Transition API switches instantly. The sign-in and passkey pages carry a continuous aurora: two ribbons of light loop on a canvas over a sky gradient for 7.2 seconds and fade out toward the bottom. The aurora can be paused; it stays still and offers no control when the system asks to reduce motion.

Ant Design tokens and CSS variables share the console's theme, with motion durations of 100, 200 and 300 ms (`--motion-fast`, `--motion-mid`, `--motion-slow`); the top bar version popover uses its own 420ms entrance and 300ms exit. Tags, ordinary controls and large floating surfaces use 6px, 12px and 20px radius tokens. Cards, list frames and overlays use continuous corners where supported, with circular arcs as the fallback. Inputs and selects are 34px high from 992px and keep 44px below that. Panel borders and surface colors set the hierarchy. Forms and records can use 8:4 or 6:6 columns in wide containers and follow natural document flow on narrow ones; form grids have at most two columns with a 20px gap. Standalone lists use `TablePanel` and `DataTable`. The list content supplies one outer frame. The table owns columns, scrolling and headers, and places dividers between data rows. Long values can wrap. Tables that scroll horizontally expose a named, keyboard-focusable region. The workspace and table content areas fade only at an edge that hides content, ease back at the end of a scroll, update instantly under reduced motion and drop the fade under forced colors. Status tags carry five semantics (success, warning, danger, info and neutral) with colors independent of the accent; the tint and border mix into the surface behind them. Tags wrap, and stay on one line inside table cells. Loading states announce "Loading" by default. Versions and identifiers use monospace text. Field labels and the consequences of destructive actions stay visible. Display settings offer a personal content background: 90% of the theme background mixed with 10% of the chosen color.

Paths identify primary pages and site scopes. Query parameters identify tabs and shareable filters. New subviews update the address through `PageTabs` and `usePageQuery`. Back, forward, reload and login restore the selected view. The UI keeps draft confirmations, one-time actions and bulk selections in local state. In-app navigation is protected by the react-router blocker; signing out first asks the active draft guards through `lib/editing/leaveGuard` and clears the session only once leaving is confirmed. Article editing and tables retain their existing components and styles. Categories, tags and media use `?tab=`, with redirects for previous links.

Each route slot is wrapped by `PageBoundary`. A page that fails to render reports the error inside the workspace with a retry, while the sidebar, operation bar and session stay mounted; the failure clears when the location changes.

## Component selection and usage

The entry point uses `StyleProvider layer` for CSS cascade order. `AppearanceProvider` supplies the same palette to `ConfigProvider` and CSS variables. Ant Design `App` provides feedback and confirmation in the active theme. The Ant Design radius tokens are 4, 8 and 12px, and shared surface contours use 6, 12 and 20px. Text, primary fills, selection and focus use separate semantic roles. Status colors are independent of the accent. An overflowing operation bar exposes a named, focusable scroll region. Reduced transparency and forced colors use a solid surface.

| Use case | Component usage |
| --- | --- |
| Page filters, tabs and actions | Call `usePageHeader({ leading, content, actions }, enabled)` unconditionally. Use `PageTabs` with `usePageQuery`. For a standalone page, use the hook's return value to determine whether to render local controls |
| Information, forms and loading | `Panel` provides a heading, status, actions and section loading. Use Ant Design `Form.Item`, `Input` and `Select` for fields. Use `PageLoading` for the initial page load. Keep loaded data and selection during refresh |
| Compare records by common fields | `TablePanel` owns the heading, actions and outer frame. `DataTable` owns the header, columns and scrolling. Use a stable business ID for `rowKey`, keep pagination or load-more in the same panel, and sort before server-side pagination |
| Browse and edit a flat list | Social links use Ant Design `Listy`, with stable draft row keys so input and focus survive edits. Use `DataTable` for record comparison |
| Results and destructive confirmation | `useFeedback()` routes brief results to `Message`, and errors or persistent results to `Notification`. Use an ID to update the same operation. State the object, impact and reversibility of destructive actions, and use `useConfirmDialog` to focus Cancel by default |
| Status, readings and machine identifiers | Use `StatusTag` for labelled states, `NumericReadout` for readings and missing values, and `VersionText` or `VersionBadge` for versions and identifiers. Use `VersionPopover` for the persistent version control in the operation bar |
| Functional icons | Use `<Icon name="refreshCw" size={16} />` from `components/icons/Icon`. The owning control supplies the accessible name. Hover and keyboard focus trigger layered motion that fits the glyph. Reduced motion uses a static outline |

The console's 66 functional icons follow the Kubai Icons layered design workflow and render through project-owned SVG and CSS. Ant Design maintains its internal semantic glyphs. Brand marks use Simple Icons and project assets.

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
| `frontend/components/platform/sidebar/SideMenu.tsx`, `sidebarMode.ts`, `frontend/styles/sidebar/sidebar.css` and `frontend/styles/shared/brand.css` (`aa21ec10`) | `DesktopSidebar`, `sidebarMode.ts` and `styles/sidebar/sidebar.css`: sidebar metrics, the three modes and the floating menu; `tests/sidebar-layout.test.ts` guards the icon axis and keeps the rail free of vertical metrics |
| `frontend/lib/workspaceNavigation.ts`, commit `4d5a679e` | Page-owned and validated query parameters in `lib/navigation/query.ts` |
| `modules/frontend-updates/ui/src/PlatformComponentsPage.tsx`, commit `c838b03f` | Shared maintenance tables for application and GitHub theme updates, organized by product version |
| `frontend/components/platform/operationbar/TopBar.tsx`, `useToolbarScroll.ts` and `libraries/ui/operationbar/operationbar.css` | `TopBar`, `useToolbarScroll` and `styles/statusbar/statusbar.css`: the single-row operation bar; `PlatformVersion` opens the running service version and commit |
| `libraries/ui/styles/progressive-blur.css` | Layered blur and a solid fallback at the operation-bar edge |
| `libraries/ui-sdk/src/scrollFade.ts` and `scroll-fade.css` | Scroll edge calculations and fades in `lib/ui/scrollFade.ts` and `styles/shell.css` |
| `libraries/ui-sdk/src/status.css` and `loading.css` | Status tag and loading state specs in `styles/base.css` |
| `libraries/ui/styles/base.css` and `controls.css` | Interface heading scale, button press feedback and the ActionButton hint in `styles/base.css` and `styles/pages.css` |
| `libraries/ui/styles/forms.css` and `stage.css` | Desktop control density and the two-column form grid in `styles/pages.css`; the page change transition in `lib/navigation/pageTransition.ts` and `styles/shell.css` |
| `libraries/ui/operationbar/StatusPopover.tsx` and `pillMotion.ts` (`a99193ee`, `f5f1b9ae`) | The top bar `VersionPopover` translates and scales between the capsule and the details |
| `libraries/ui/styles/panel.css` and `surface-geometry.css` (`d3e4e8ff`, `a99193ee`) | Shared list frame, row dividers and radius tokens |
| `modules/login/ui/src/LoginAurora.tsx`, `LoginSurface.tsx` and `login.css` (`b336dd75`) | The aurora of the sign-in and passkey pages: `AuthAurora`, `lib/ui/aurora.ts` and `styles/base.css` |
| `libraries/platform-ui/components/AppearanceProvider.tsx` and `libraries/platform-ui/lib/appearance.ts` | `lib/theme`: browser-local light and dark modes, twelve accent presets, a custom color and a personal content background (`3ce49448`) |

`App.tsx` and `lib/navigation` own page entry points. Feature code lives in `pages/` and the corresponding `features/`. Tables, panels, version controls and operation-bar slots belong in `components/`. Relative imports point only at the same or a lower layer: `lib`, `components`, `features` and `pages` depend upwards in that order, the entry files are unrestricted, and a component that composes pages belongs in `pages/`. `tests/boundaries.test.ts` checks the import direction and that the page registry in `App.tsx` covers every navigation item. `withPageTransitions` turns the page change transition on once at the router entry (`main.tsx`), so no navigate call or link passes `viewTransition`; it applies to forward navigations that change the path and to the matching back and forward trips. The entry point uses `StyleProvider layer` to give shared styles and component tokens explicit cascade precedence. Site permissions, sessions, date preferences and static publishing follow FuyaoManager's own contracts.

## Adaptation boundary

The component and visual baseline comes from the robot platform's local `dev` at `12d9e487` (2026-11-28). The trigger keeps elliptical ends, and the version popover measures the placement resolved by Ant Design. Connecting shapes, pulses and progress rings serve the robot platform's device controls and status.

The HTTP registry follows domain ownership from `43f0f670`, `2b49c132` and `b5223cb8`, keeping shared runtime state in the same Go package and preserving the OpenAPI contract. The robot platform's account presets and workspace archive fallback in `bd11ea24` and `12d9e487` depend on its workspace and package model. FuyaoManager controls access through platform roles, site memberships and workspace capabilities. See [Architecture](../README.md#architecture) for responsibilities and data flow.

Devices, drivers, cockpit and monitoring workbenches belong to the robot platform. Independent frontend packages, sandbox runtimes and background extension slots depend on its deployment and extension mechanisms. Its tree tables serve existing parent-child groups. FuyaoManager's maintenance lists use flat records. The sidebar keeps the Ant Design keyboard menu and the narrow-screen drawer's draft protection. This adaptation uses FuyaoManager implementations and assets.

One place is narrowed to this console: the robot platform keeps its operation bar to a single row at every width. This console's session controls include an account button and need about 225px at minimum; on a narrow screen a single row would leave about 100px for the page area, so containers below 720px keep the two-row layout of 2026-11-14 (`6d7b8fa`, `8e001d3`).
