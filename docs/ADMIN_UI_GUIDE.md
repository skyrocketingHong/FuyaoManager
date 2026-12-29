**English** | [简体中文](./ADMIN_UI_GUIDE_ZH.md)

# Management Console UI and Interaction Guide

This guide applies to web management consoles whose main tasks are finding, comparing, configuring, reviewing, and monitoring records. Use neutral surfaces, fine borders, and a clear type hierarchy so users can scan information quickly, predict the effects of actions, and recover their state.

The [console reference](./UI_REFERENCE.md) lists component paths, settings and project exceptions. Decide where navigation, actions and status belong before choosing components. Use section 10 to check keyboard access, narrow screens, errors and fallbacks.

## 1. Visual foundations

### Color and hierarchy

- Define semantic tokens for the page background, panels, table headers, overlays, primary text, secondary text, dividers, control borders, and focus indicators. Use surface color, spacing, and fine borders to establish hierarchy in ordinary content. Reserve shadows for surfaces outside the document flow, such as dialogs, menus, and notifications.
- Map the brand color to separate roles for fills, text on fills, link text, selected backgrounds, and focus outlines. Check contrast against the actual background for each role. Derive a suitable color for each role from the brand color.
- Give success, warning, danger, information, and neutral states independent semantic colors. Keep their meaning consistent when the brand color changes, and express each state in text as well. Use warning for a paused task or a manual stop that needs attention, danger for an execution error, and neutral for normal idle or routine deactivation.
- Keep the same semantics and information hierarchy in light and dark themes. Follow the system setting by default and allow a personal override. Use at least 4.5:1 contrast for normal text and 3:1 for large text as defined by WCAG. Check essential control boundaries, focus indicators, and state markers against non-text contrast requirements.

### Skin and color mode

Choose Business, Technology or Liquid Glass under Skin. Business follows the system or uses light or dark mode. Technology immediately selects dark mode and locks the color mode control. Returning to Business restores the previous mode. The Business accent is independent of the Technology palette, which supports Ice Blue, Teal, Ocean Blue, Jade, Aurora Cyan, Violet, Amber, Silver or a custom color.

Liquid Glass (`liquid-glass`) supports system, light and dark modes. Clear, Feather, Frosted, Thick and Vivid presets keep the chosen tint, background and motion settings. Adjust light and dark materials separately and compare them side by side or against saved values. Apply commits the material edit. In a brand or display editor, apply the material first, then save the enclosing form.

The sidebar and toolbar each share one glass surface across their controls. Alignment, type weight and spacing group text, readings and charts. Sticky headings keep an opaque backing. Movable workspace cards and popups retain a highlighted rim. While dragging a slider, its value and track follow the input immediately. Only the visible thumb stretches and settles. Increased contrast or reduced transparency switches to solid surfaces. See [Douasa’s Liquid Glass article](https://x.com/i/article/2136811064540925952).

Glasswork displaces the edges of eligible surfaces. Chromium prefers SVG. Other browsers can use WebGL over a procedural scene. CSS glass and opaque surfaces provide fallbacks. Only the shell draws the full-screen scene. Cards and device pages never sample the parent window, video, maps or measurements. Static, Light, Standard and Enhanced control ambient motion, refraction and pointer highlights. Reduced transparency, forced colors and control pauses take precedence.

Technology offers Static, Subtle, Standard (default) and Enhanced motion. Subtle uses a pulsing dot field and header signals. Standard adds circuit traces, a rotating dial and interaction highlights. Enhanced adds particles and a perspective grid. Only the shell draws the full-screen field. Pausing calendar decorations leaves skin effects running. Changing motion intensity leaves the decoration schedule and its pause setting intact. Ambient motion pauses on hidden pages and can scale back on slower devices. Card headings, buttons, status indicators, progress, charts and sign-in use matching SVG details. Effects preserve input, focus outlines, alarm meanings, emergency controls, measurement scales and raw video. Reduced motion keeps details static. Forced colors hide decorative effects.

### Type scale, density, and shape

| Role | Compact desktop starting point | Usage |
| --- | --- | --- |
| Type scale | 12px labels, 13px secondary text, 14px body text, 16px section titles, 20px page titles | Use hierarchy and spacing to increase density while keeping body text and labels legible |
| Font weight | 400, 600 | Use 400 for most body text and labels. Use 600 for headings, table headers, key readouts, and the current navigation item |
| Spacing | 4, 8, 10, 12, 16px | Assign tokens to icon-to-label gaps, controls in the same row, and space inside and between panels. Start by removing duplicate headings, borders, and unnecessary gaps |
| Controls | Start with 32px toolbar buttons and 16px action icons | Keep action labels legible. Give primary touch actions a target of at least 44px |
| Corner radius | Three tiers for tags, controls, and panels | Share one radius scale. Provide standard rounded corners as a fallback for continuous corners. Preserve the outlines of circular avatars, status dots, and capsule ends |

### Concentric corners for nested surfaces

Use the adjacent card, dialog, or control as the reference outline. Specify its shape and radius source, the actual insets from both sides of each corner, the minimum inner radius, and which corners follow the reference. Include any border width and padding that contribute to the inset. A detached component uses its own semantic radius.

When the outer outline is known and both adjacent sides have the same inset, calculate the inner radius as `max(minimum radius, outer radius − actual inset)`. Use a `0px` minimum where square corners are valid, such as for an inset segmented-control thumb. Where only some corners adjoin the outer outline, calculate those corners individually and use the component's semantic radius elsewhere. Flush seams can use square corners. Check the clearance on every side when using a uniform radius.

Set a standard fallback with `border-radius` and enhance continuous outlines with `corner-shape` where supported. Specify Figma corner smoothing separately for the platform and component. Check wide and narrow layouts and the standard rounded fallback during visual review. Draw a single border around each control where a boundary is needed.

### Spacing between buttons and tags

Set spacing between adjacent items with the group's `gap`. Use `--control-gap` (8px by default) for groups of standalone buttons and groups that mix buttons and tags. Use `--tag-gap` (4px by default) for groups of read-only tags such as roles or statuses. Derive both tokens from the shared spacing scale. Reset the default margins on tags within a group and use container padding for space at the ends.

Measure the gap in CSS pixels between the outer borders of adjacent items. For a row of `n` visible items (`n ≥ 1`), the occupied width is `Σwᵢ + (n − 1) × gap`, where `wᵢ` is an item's border-box width and `gap` is the column gap. Disabled buttons, loading buttons, and buttons with tooltip wrappers each occupy one slot.

Let ordinary groups wrap at the available width and use the same token for row and column gaps. Use a 4px row gap when a compact card header wraps. Fixed single-line top bars can scroll horizontally within their own regions. Segmented controls, split buttons, and inputs with attached buttons keep their component layout and occupy one slot in the surrounding group.

On focus, draw one 2px primary outline with a 2px gap around the field. Password, number, date, searchable select, and affixed inputs show this outline on the outer control only. Preserve error borders and keyboard focus on independent buttons. Use the system highlight color in forced colors mode.

Keep the select trigger at the width set by its layout when the selection changes. Match the popup to the trigger if the widest option fits. Otherwise, use the average width of the widest and narrowest labels in the menu font, plus padding and space for check marks. Keep the popup inside the viewport. Keep labels on one line. Scroll only text that overflows, pause on hover and keep text static when the system requests reduced motion.

### Buttons with icons

For buttons with semicircular ends, set the end radius to half the button height. Align the center of the leading icon container with the center of the leading end. If the shape of an arrow or triangle makes it look off-center, adjust the glyph within its container and keep the icon container and text in place.

Use a dedicated `gap` between icon and label. Trailing padding controls the space after the label. A 40px capsule can use a 24px circular icon, leaving 8px of clearance when the two are concentric. With a 10px icon-to-label gap and the label's trailing edge aligned with the diameter of the opposite semicircle, the maximum horizontal clearance at that end is 20px. The average across the full button height is `πr/4 ≈ 15.7px`. Measure the icon-to-label gap and the average trailing clearance separately. Check standard and continuous corner buttons against their own shape and padding.

> For a capsule button with an icon, specify the button height, icon container, gap, and trailing padding. Align the icon container with the center of the end cap, then check different glyphs, short and long labels, icon-only mode, and narrow screens. Give icon buttons accessible names.

### Kubai outline icons with motion

Use the Kubai Icons line series for the sidebar, back buttons, account actions, and common navigation actions. Use the `outline` variant of Kubai Line (`kubai-line`), with an unfilled outline, round stroke caps, and a single foreground color. Use the same variant throughout a navigation area. Use a 24 × 24 vector grid with a baseline stroke width of 2 grid units. Center 20 × 20px glyphs in 24 × 24px sidebar slots. Start with 16 × 16px for general icons in compact toolbar buttons and capsules. Let the icon inherit the default, active, danger, or disabled color from its control. Keep the outlined shape when selected. Preserve the artwork of brand marks, real avatars, and domain-specific assets. [Kubai Icons](https://github.com/kubai087/kubai-icons/tree/v2.1.0) · [Kubai Line](https://github.com/kubai087/kubai-icons/tree/v2.1.0/styles/line)

| Trigger | Motion |
| --- | --- |
| Mouse enters an enabled control | Let the entire menu row or button trigger the motion. Play one meaningful action per pointer entry, such as a folder opening or a refresh arrow rotating |
| Click, tap, or keyboard activation | Perform the action immediately and optionally animate the icon once. If hovering already started the motion, continue from the current pose to avoid playing it twice |
| Pointer leaves or quickly re-enters | For icons that return to rest, transition smoothly from the current pose. Re-entry can interrupt that transition and continue from the current pose. Play once while the pointer stays over the control |
| Initial load, focus alone, scrolling, or status polling | Keep the icon still. Show keyboard focus with its own ring and indicate the current route through the active state |
| Disabled control, reduced motion, or unavailable animation | Use the same static outline and retain the accessible name and any required state description |

Attach motion to the real link, button, or menu item. Decorative SVGs stay out of the focus order and leave pointer input to the parent control, which supplies the accessible name. Express state through text and highlighting. Animations may end when navigation removes their controls. Pin the icon release and use the same icon name and outline for the same action. Follow the applicable upstream licenses for published icons and component packages and for the Skill source files. [Kubai licensing scope](https://github.com/kubai087/kubai-icons/blob/v2.1.0/LICENSING.md)

## 2. Navigation, page headers, and scrolling

### Sidebar structure and account entry

From top to bottom, a desktop sidebar contains the brand, the current workspace or object when applicable, an overview or back link, navigation, and footer information. The brand links to an overview the current account can access. Give the menu its own scroll area and bring the active link into view when it changes. Keep the shell height and footer alignment stable during navigation. Use real links for overview, back, and addressable menu destinations so users can open them directly, use browser Back, or open them in a new tab.

Place any environment label and copyright information above the signed-in account button. Keep the account button outside the scrolling navigation. In expanded mode, show the account icon and sign-in name. In icon-rail mode, retain a centered account icon and accessible name. Mouse or keyboard activation opens the account menu upward, aligned to the leading edge. Keep account actions in this menu. Use the environment label to identify the current environment. Give the software version a fixed capsule entry below the account avatar in the sidebar footer, after the account button. Show the source and version in the expanded sidebar and only the version on the icon rail. Both use centered monospace text with the larger year above the smaller remaining components. Center a lone year on one line. Ellipsize long lines and keep the full accessible name. Clicking or activating the button by keyboard opens the full version and build details above it without changing the trigger text or its position.

Only the background of the sidebar version button expands. The standard details panel scales uniformly from 93% on the side nearest the button, retaining its rounded corners and gap. The panel and text start moving together and reverse from the current frame. Show loading feedback within the panel and reserve space for the data rows.

| Desktop shell baseline | Dimensions and behavior |
| --- | --- |
| Sidebar width | 208px expanded and 52px in icon-rail mode |
| Navigation row | Overview, back, workbench, and other navigation links share a row height. Use 40px on desktop, at least 44px with a coarse pointer, and an 8px radius for the selection background |
| Menu alignment | Center the 24px icon slot 26px from the leading edge. Leave 8px above and below the divider between fixed links and the menu |
| Group headings | Use a 36px heading area in both modes. Show one line in the expanded sidebar and hover preview. In icon-rail mode, split headings of 4–6 Chinese characters into lines of 2 + 2, 2 + 3, or 3 + 3. Allow up to two lines for other headings |
| Top bar and controls | 44px top bar, 32px standard controls and capsules, 12px horizontal padding, and 8px between controls on the same row |

Keep the icon rail collapsed on hover by default. Offer tooltips on hover and keyboard focus while only icons are visible, and close them when the labels expand. When users enable hover to expand in personal appearance settings, a desktop mouse can open a temporary preview. Pressing Escape closes it. Retain the current location, accessible names, and visible keyboard focus in both modes.

Keep icon centers on a fixed axis and row heights consistent across expanded and icon-rail modes. Align the current object and account marks to that axis. In the workbench, show the corresponding fusion device's avatar and name in the object row. Scroll long names within the fixed space using the shared overflow behavior. Reveal labels in place on expansion and retain the object avatar and group headings on collapse. Give menu and account controls a full-row hit area, inset the selection background, and mark the boundary to the main content with a thin divider.

Place the single sidebar toggle at the leading edge of the top bar, outside the page tools' scroll area. Keep company branding in the sidebar. Center the company mark in the icon rail and show the wordmark with vertical and leading padding when expanded. Transition the sidebar space and the content edge together with about 300ms of ease-in-out timing, and fade labels over about 150ms. Let a quick reversal continue from the current width and update keyboard focus and selection immediately. On narrow screens, collapse to the left icon rail and use the toggle to expand the sidebar above the content. Switch the layout directly when the system requests reduced motion.

Keep the sidebar and top bar mounted when navigating between ordinary pages or changing query-driven tabs. Move the main content a short distance in the direction of navigation over 300ms on desktop or 450ms on narrow screens. Use three quarters of that duration for keyboard input. With reduced motion, use a 150ms fade. Switch directly during a sidebar hover preview, when entering or leaving the cockpit or workbench, or when the browser lacks View Transitions support. If navigation removes the focused element, move focus to the named main region. When a page fails to load, offer an in-place retry or a link to the overview within the same shell. Reload the document to recover stale chunks after a deployment.

### Active labels in the sidebar and tabs

Use font weight 400 by default for sidebar labels, `Tabs`, and `Segmented`. **Use 600 for the current active item.** Keep an item's existing weight when it is hovered or receives keyboard focus alone. Once the change takes effect, apply the heavier weight to the new active item immediately and restore the former item to its normal weight. Reserve space for labels at weight 600 so adjacent items remain in place.

The following values provide a reproducible light and dark shell. When the brand color changes, derive readable selected text, selection backgrounds, and focus colors while preserving the hierarchy of each role.

| Color role | Light | Dark |
| --- | --- | --- |
| Main background | `#F2F5FA` | `#10151D` |
| Sidebar surface | `#F9FBFF` | `#141B25` |
| Default text and icons | `#1E293B` | `#E7EDF5` |
| Hover background and segmented track | `#E9EEF5` | `#253143` |
| Selection background | `#E8F1FF` | `#182D4C` |
| Selected text, icons, and focus | `#1367DC` | `#4E98FF` |

| Control | Source of active state | Indicator |
| --- | --- | --- |
| Sidebar navigation | Use the current route and set `aria-current="page"` | Share one muted selection background |
| Short view or mode switcher in the top bar | Use the effective controlled value and keep native radio-group semantics. For a route-driven switch, derive the value from the current route | Move an indicator that uses the `Segmented` selected surface and inner contour |
| Switching between related content panels | Let the open panel determine `activeKey`. Retain the selected semantics and the link between the tab and its panel | Use the built-in underline for line-style `Tabs` |

Use a separate 2px visible outline for keyboard focus. Update the active weight and accessible state together when the route or panel changes. When horizontal space is tight, scroll within the corresponding region until the active tab is fully visible. In forced colors mode, keep a clear selection marker and a distinct focus indicator.

Subtract the actual inset from the track radius to derive the inner radius of a segmented control. Selected items, the moving thumb, and hover and press backgrounds share that inner contour.

**Selection indicator.** Share one indicator within each sidebar group and top-bar segmented control. Measure the actual row or label. Stretch the leading edge first, then bring the trailing edge along. Retarget from the current frame during rapid switches. Use `ease-in-out` over 280ms on desktop or 420ms on narrow screens, with three quarters of that duration for keyboard input. Align directly on initial load, scroll, collapse, resize, or a group change. With reduced motion, fade the indicator in at the target over about 150ms. Keep it out of pointer input and the accessibility tree.

### Top bar item order

Center the platform name on its own row within the available workspace. Business uses fading dividers. Technology uses circuit traces and a beveled plate. Narrow the decorative wings before reducing the type size and keep the full name available if truncated. Measure the toolbar separately. Use the combined height for content, sticky headers, instruments and popovers.

The top bar keeps navigation, filters, and page actions on the left. It keeps status and shortcuts to details used across tasks on the right. Omit entries that do not apply and preserve the relative order of the remaining entries.

| Region | Left-to-right order | Usage |
| --- | --- | --- |
| Left | Sidebar toggle → location and scope switcher → page tabs or views → search and filters → primary and secondary page actions | Keep the toggle outside the scroll area. Omit breadcrumbs when the sidebar already makes the location clear. Keep row actions in the row and show bulk actions when a selection exists |
| Right | Current workspace or system status → pending items → shortcuts for the current object → secondary task capsules for the page or workspace | Show entries that are useful and authorized in the current scope |

When space is tight, let the page tools on the left and status capsules on the right overflow within their own regions. Reduce compressible capsules one at a time to named icon buttons, preserving their order and essential direct actions. If needed, scroll within the region. On narrow screens, wrap lower-priority controls or move them into a clearly labeled More menu to avoid page-wide horizontal scrolling and clipped labels. Give high-risk actions that require immediate access a dedicated entry.

### Status and legends in page and card headers

Use the existing header slots for persistent status, indicators, and legends according to their scope. The status area of the shared page header holds information that applies to the entire page or is shared across cards. Information specific to one card belongs in its header, even when the card fills the main view. When a component can appear as a standalone page or an embedded card, use the header for its current context.

Show each item once per view. If the card header displays it, omit it from the page header. Keep these items out of body content, footers, and persistent overlays.

During review, first check whether both displays can appear together. Then compare the object, metric, and time period. Different wording, icons, or colors can still duplicate the same status. Exclude fallback controls that appear only when the original control is unavailable. Page summaries and card details can coexist. For example, the page header may count available video sources while each card header reports the state of its own feed.

On a server page, place the sampling time and scope in the page header. Identify the file system and available space in the disk card header and label incoming and outgoing traffic in the network legend. Clear stale health indicators after a host change or sampling timeout.

In both headers, show critical status first, followed by the legend. Show legends inline. On narrow screens, keep critical status visible and wrap each marker with its label as a unit. When a host slot only accepts text, render color scales and line styles in the local map or video header. Keep actual markers on the map, row status in the row, and validation messages and local warnings next to their targets. Keep emergency stop, explicit stop, and access to the original operation receipt independently available.

### Backgrounds and scroll edges

Let ordinary management pages fill the available width. Apply aspect ratio constraints within the relevant areas for video, maps, and specialized observation views. Use a continuous theme surface for the shell and define the boundaries of local content backgrounds. Keep optional animated backgrounds below the content and outside pointer and keyboard interaction. Prefer continuous movement and show a static frame when reduced motion is enabled.

Use the same `ProgressiveBlur` for the toolbar, sidebar menu, bottom edge and card footers. Mirror the top and bottom gradients. Fade the tint from the edge. On the toolbar, window bottom and card footers, fade the 4px backdrop blur from the midpoint of the overlay. Reveal the top band when content has scrolled beneath the toolbar, and the bottom band while more content remains below. Draw the blur on a separate overlay and apply the mask to that layer so content and input remain available. Leave clear space for content at the top and bottom. Show the bottom fade only while more content can be scrolled into view, and reveal the entire last row at the end. Keep the fully opaque segment short to avoid hard edges, repeated solid strips, and extra borders. Frame the sidebar menu with two equal hairlines aligned to the icon slot, with 8px of space on each side of each line. Where menu items extend out of view, blend 4px and 1.5px blur layers toward the clear center. At either scroll limit, remove only that edge effect and keep the sidebar backdrop blurred. Use solid surfaces and clear boundaries where needed under reduced transparency or forced colors.

Native scroll containers handle wheel, trackpad, keyboard and find-in-page navigation. In areas with overlay scrollbars, measure the browser's scrollbar gutter. Keep the thumb visible when the browser reserves space. Otherwise, fade it out 800ms after scrolling and hover end. The 4px thumb expands to 8px on hover. Cap its length at 40% of the track, prioritizing a 32px drag target on short tracks. A track click advances 90% of the visible area. Keep the horizontal bar for wide tables at the bottom of the visible scrollport.

Grouped lists can show a group name during drag. Document ticks preview the heading and first line on hover and jump on click. Keep the original headings and navigation accessible. Exclude decorative rails from keyboard focus and the accessibility tree. Use native bars on touch screens and in forced colors. Disable fades and easing for reduced motion.

### Platform decoration overlay

Keep eligible decorations mounted across routes, below dialogs and feedback. Leave pointer, focus and keyboard input with the page. Place perimeter plates below their sibling illustrations and give holidays priority over solar terms and seasons. Protect readability in control and editing views. Use one pause/resume control. Disable decorations in forced colors and allow only static effects under reduced motion.

Order rules from bottom to top and draw each effect at its first match. Explain why a filtered list cannot be reordered. Combine adjacent and overlapping periods by browser-local date and split intervals at midnight. Include the start time and exclude the end. Keep the displayed month and selected day after edits or reordering.

## 3. Choosing Ant Design components

For new interfaces and remediation of existing ones, apply this guide to host pages, embedded modules, standalone extensions, and driver pages and widgets. Review each actual entry point and refactor the parts that diverge from the guide. Check the latest stable Ant Design release and its current design and component documentation. Use the latest suitable public, non-deprecated APIs supported by the actual runtime. Verify affected consumers before upgrading a dependency. In a constrained or isolated runtime, use the shared or native control that meets the same interaction requirements and verify the bundle limits, accessibility, permissions, and operation feedback.

### Modern Web Guidance

Before adding or changing a web interface, CSS layout, motion, or browser interaction, look up the user-facing behavior in the latest Modern Web Guidance. Search for one concrete capability at a time with a short English query. Retrieve a matching guide in full, then check MDN, the specification, and support in the target browsers, including any embedded WebViews. Adopt applicable modern browser features with the fallbacks the target runtime requires. Reuse component libraries or shared controls where they meet the requirements. [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance)

```sh
npx -y modern-web-guidance@latest search "auto grow textarea"
npx -y modern-web-guidance@latest retrieve form-fields-automatically-fit-contents
```

Choose a compatibility strategy for the actual browser support policy. Use Baseline as a reference. When a capability is newer than the target environment, keep a usable basic interaction and enable the enhancement with `@supports` or the relevant API feature check. Add a fallback implementation when the basic interaction falls short of the product requirements. See the [auto-growing text area example](#text-areas-that-grow-with-their-content) for `field-sizing`.

Use existing shared components for domain-specific flows. Choose Ant Design primitives by the task the user needs to complete. Keep native semantic elements for links, document sections, and native keyboard behavior.

| User task | Component | Usage |
| --- | --- | --- |
| Compare records across common fields | `DataTable` | Use named columns and a stable business `rowKey`. Let the table own column widths, sorting, fixed headers, and horizontal scrolling |
| Browse attachments, members, or ordered items | `Listy` | Show each item's name, status, and relevant actions. Add sorting behavior when order matters |
| Switch between mutually exclusive views in the same area | `Segmented` | Use for a small set of short, single-select options. Use links for page navigation and `Tabs` for related content panels |
| Choose an object or parameter | `Select`, `Radio.Group`, `Switch` | Use searchable `Select` for longer option lists and object selection, radio buttons when a small set of options needs to be visible together, and a switch for a clear binary setting |
| Read structured details or complete a form | `Descriptions`, `Form.Item` | Use visible, associated labels and consistent validation. Keep formats, units, and errors close to the input. Show raw payloads only where users need to view or edit raw data |
| Select or upload a file | `Upload` | Reuse file selection, type handling, and state display. When users switch files in quick succession, let only the current file update the preview and validation. Distinguish selection, upload, acceptance, and successful application |
| Act on a row or from the page header | `Button`, `Dropdown` | Keep the primary action visible. Group secondary or infrequent actions in a More menu as needed. Use a shared button wrapper that exposes why the action is disabled |
| Change appearance | `Segmented`, `ColorPicker`, `Select`, `Switch` | Choose controls for light and dark mode, accent color, background style, and behavior toggles respectively |
| Pause the current flow for a short task | `Modal`, `Popconfirm`, `Drawer` | Choose the container by scope and risk. Reuse existing forms, validation, and action handlers |

Business tables share header styling, row spacing, dividers and sort indicators. Columns with `dataIndex` sort by field value by default. Supply a `sorter` comparator for derived values and use `sorter: false` for actions and drag handles. Activating a sortable header cycles through ascending, descending and original order. For server pagination, use `manualSorting` and enable only supported fields. Sort before pagination. Preserve the business order in manually arranged lists.

Use `ConfigProvider` to map shared semantic CSS variables to Ant Design tokens. Use `App.useApp()` for messages, notifications, and programmatic confirmations so they inherit the current theme, locale, and overlay context. Prefer supported, non-deprecated APIs in the installed version, theme tokens, and public semantic `classNames` and `styles`. Share equivalent controls and global notification containers across pages, and avoid selectors that depend on private DOM structure.

Use the default-size `Switch` and the shared theme in forms and tables. Keep the pill track, round thumb, keyboard focus, and disabled state. Place the setting label outside the track and associate it with the control. Convey state through thumb position, theme color, and the accessible state. Place any essential consequences or disabled reasons beside the switch.

### Mutually exclusive actions

Use one control for mutually exclusive actions on the same object or view. For a two-state action, reuse the same button and name what it will do next. For example, offer “Follow view” from the overhead view and “Return to overhead” while following. Use a segmented control or another single-select control when users need to choose among several exclusive options. Preserve the control’s position, keyboard focus, and clear accessible name as its state changes. Keep emergency stops, explicit stops, and checks of original operation receipts independently reachable when required for safety.

## 4. Tree tables, expanded rows, and collapsible panels

| What needs to expand | Component pattern | When to use it |
| --- | --- | --- |
| Actual child records that share the parent columns | `Table` tree data via `children`, with `childrenColumnName` when needed | Organize records by directory, category, or hierarchy. Category rows show a heading or summary, and only actionable data rows participate in row and bulk actions |
| Additional information about one record | `Table` with `expandable.expandedRowRender` | Show a log entry's details, notes, rationale for execution, or additional fields. Use `rowExpandable` to limit expansion to rows with content |
| A related record set that needs its own header | Nested table in `expandedRowRender` | The details belong to the parent and have a different schema, as with orders and delivery batches. Give the nested table its own columns and stable row IDs |
| Groups of content that do not require aligned columns | `Collapse` | Display settings explanations, API groups, or independent sections for reading. Allow multiple panels to stay open if users need to read them together |
| Content that users read or reorder item by item | `Listy` | Use for members, attachments, or ordered items. Use a table to compare multiple fields |

- Use tree `children` or `expandedRowRender` on a given table. When a hierarchy also needs record details, put a drawer or a dedicated details link on the relevant data row. Use a dedicated, focusable disclosure button that exposes the current state. Activating a row action or checkbox should leave the row's expanded state as it is.
- For frequent bulk review, include Expand all and Collapse all in the table header. Detail rows can use `expandable.showExpandAll` in Ant Design 6.7.0 and later versions that support it. Check `rowExpandable` and the pagination scope. Manage bulk expansion for tree tables through `expandedRowKeys` and `onExpandedRowsChange`. Use `defaultExpandAllRows` for initial expansion and controlled state for dynamic filters or data loaded later.
- If some rows are open, the bulk control expands the rest. Once all are open, the same control collapses them. Specify whether it acts on the current page, current filtered results, or the full loaded tree. Define a separate scope for cross-page actions and make it clear which data is loaded.
- Keep visibility, selections, drafts, and pending operation results separately by stable business ID. Preserve valid business state when users collapse, filter, or refresh rows. Show local loading and recovery within async details. An expanded row can still be loading or have failed.
- Draw one outer frame for a standalone table and use the same column configuration for its header and rows. Remove duplicate headings, borders along the bottom, and extra corner frames. The first column may show a long identifier and secondary information on two lines. Give users access to full versions and digests. Leave enough space at the end for the last row and its actions to scroll fully into view.
- Truncate long table text to one line per field. On hover or keyboard focus, show the full text in an Ant Design `Tooltip` and disable the native cell title. Keep the text selectable and preserve existing redactions. In multi-line cells, truncate each field separately. Keep status indicators, actions and expanded details visible.

## 5. Drag-and-drop reordering

- Enable drag and drop when order affects the task. Use a dedicated, focusable handle that announces its label and current position. Keep links, inputs, and delete buttons independently operable. Once a sortable component is in place, remove always-visible Move up and Move down buttons from each row.
- In tables with editable row order, place a dedicated drag handle in the leftmost column. Align it with the data rows and keep it reachable during horizontal scrolling. Start row dragging from the handle and leave switches, inputs, links, and other row actions independently operable.
- Support mouse and touch drag, plus keyboard pickup, move, drop, and cancel. Provide a single-pointer way to reorder without dragging, such as opening the same handle and choosing “Move to position N.” Announce the current item, target position, drop, and cancellation to screen readers.
- Track the dragged item by its stable business ID and keep valid drop targets available. Follow the pointer directly and reorder the preview only after crossing a valid target. Keep focus on the item after the drop. Allow cancellation during the drag and restore the preview when canceled.
- In a multi-item editing flow, record the order in the draft and submit it on an explicit Save. When reordering applies immediately, state the outcome and restore the previous order or offer a retry if the server rejects the change. Submit the business operation once the gesture commits.

## 6. Shared cards, readouts, and status capsules

An outside click dismisses the open capsule without activating controls or embedded pages underneath. Keep device and emergency stops directly accessible. Each component measures its content height. The host constrains the panel to the viewport and allows scrolling inside it.

**Standard panels.** Give one container responsibility for the frame, heading, status, metadata, and loading state. Put the title and actions in the same header and let actions wrap individually as space runs out. A monospace version can follow the status. Keep the header in the document flow by default. Use a sticky header only when the panel owns a vertical scroll area, and keep the first row and keyboard focus visible. Let content grow to its natural height and give the table control of its column widths and horizontal scrolling. The shared component owns presentation and common interactions. Its caller owns the data, permissions, and business results.

**Workspace cards.** Let the host draw the outer frame and keep the root surface of embedded content transparent. Add dividers between internal sections where needed. Place frequent actions and status in the header. The title and, where required, a monospace version can sit in small type at opposite ends of the footer. Scrolling content can pass beneath a translucent footer. Keep the boundary visible when the content stops. An empty header takes up no fixed height. Use the same state vocabulary for loading, no data, errors, and actual progress.

**Readouts and identifiers.** Standardize the label, value, and unit of numeric readouts. Use monospaced digits for changing values and reserve space for the sign, integer, and decimal components in the expected range. Keep the label column aligned when a value sits beside a label. Distinguish missing and stale readings from a measured zero. Use shared monospace styling for versions, IDs, digests, and request identifiers. Give users a way to see or copy the full value. When comparing versions, show the current version, target version, and status. Use the danger color and explain the difference when a discrepancy needs action. Use an information or neutral cue for routine updates.

**Status capsules.** Use right-side capsules for compact summaries that users need to scan regularly and can expand in place, such as the current object, a pending count, or an active task. Use a `StatusTag` or text to display a read-only status. Use standard page controls for search, filters, refresh, and ordinary one-time actions. Show a pending-items shortcut when its management page needs a persistent entry or when pending results exist. Show a secondary task capsule only when the task is relevant and actionable in the current workspace.

Give each object one capsule. Order its content from left to right as the object icon, a short title or core status, and any essential frequent actions. Open the existing detail view from the icon or summary button. When one object has several genuinely frequent actions, place a small number of controls in the same frame. For mutually exclusive business states, use the same location for the available next action, such as “Pause” or “Resume.” Use the existing page or dialog for complex editing, multistep flows, and dangerous confirmations. Keep emergency actions independently available. Start with a 32px-high capsule with semicircular ends and a 32 × 32px icon-only state. When controls share the frame, use a 36px frame with 4px padding on all sides and 28px-high controls with 14px corner radii. Expanding or collapsing preserves the session, current input, focus, and pending operation results.

Capsules, selectors, inline controls, version details and popovers follow the skin. Business uses slightly raised surfaces with fine borders. Technology uses a double rim, tick marks and fading separators. Match the outline across the trigger, joint and panel. Keep real progress and status text visible with motion off. Decorations must not change the measured width, hit area or keyboard focus.

**Anchored overlays and progress.** Expand a detail overlay from its trigger and return it there on close. Reuse content already available on the page. Start a status capsule panel at 93% of its size, centered on its horizontal overlap with the trigger and 6px closer to it, then translate, scale, and fade it into place over 240ms for desktop pointer input, 300ms for touch, and 180ms for keyboard input. Return it along the same path over 160ms, 210ms, and 120ms. Fade content in from 4px toward the trigger and hide it by 70 percent of closing. Use a 120ms fade with reduced motion. Fall back to a separate overlay if the connected overlay lacks space or the join geometry is unsuitable. When progress follows a control's inner border, align it concentrically with the outline, base it on actual progress data, and provide text. Use `Progress` for determinate progress. Effects such as `BorderBeam` may indicate activity alongside a static state and accessible text. Keep decorative layers out of the input path.

### Capsule morphing

Status capsules for tasks with distinct execution stages may change shape in response to trusted task state. Size the width to the content. Use a 32px-high capsule with semicircular ends when idle. While a task is running, use a 34px-high capsule with a 17px corner radius, a 9% information tint, and a border that mixes in 38% of the information color. When trusted data reports success and 100% progress, use a confirmation capsule that returns to the compact size with a 9% success tint and a check mark before the status text. Warnings and errors keep the compact size, their own status text, and semantic colors, with a border that mixes in 32% of the progress color.

Transition the width and height of the same button over 420ms using `--spring: cubic-bezier(.34,1.56,.64,1)`, the corner radius over 240ms with `ease-out`, and the background and border colors over 200ms with `ease-out`. Update status text immediately and continue from the current shape when another state arrives. Preserve button focus and the existing panel toggle on click, Enter, and Space.

On entering the running state, the capsule may animate four waveform bars that are 2.5px wide and 2.5px apart. Alternate their height between 4px and 14px for three 550ms phases with `ease-in-out`. Stagger the bars by 0, 120, 240, and 80ms, respectively. The bars return to a static shape within 1900ms, while task status and progress continue to follow real data. With reduced motion, change dimensions immediately and keep the bars static.

## 7. Forms, dialogs, and feedback

### Text areas that grow with their content

For multiline fields whose contents vary in length, such as notes, descriptions, and feedback, use a native `<textarea>` with `field-sizing: content`. Fix its width to the form column. Let the field grow when text wraps or users paste multiple lines, and shrink when they delete content. Set minimum and maximum heights and scroll vertically inside the field when it reaches the limit. The examples below use 5rem and 16rem as starting values. Keep ordinary single-line inputs and toolbar filters at a stable size.

Set the height to `auto` for content-driven sizing. Check global styles, inline component styles, and the parent container for fixed heights or vertical stretching. Use short placeholders and place longer instructions outside the field. Keep a visible label. Test an empty value, an initially populated field, wrapping, paste, deletion, narrow screens, and scrolling at the height limit. [MDN field-sizing](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/field-sizing)

**Native CSS**

```html
<label for="notes">Notes</label>
<textarea id="notes" name="notes" rows="3" class="auto-grow-field"></textarea>
```

```css
textarea.auto-grow-field {
  box-sizing: border-box;
  display: block;
  inline-size: 100%;
  block-size: auto;
  min-block-size: 5rem;
  max-block-size: 16rem;
  overflow-y: auto;
  resize: vertical;
}

@supports (field-sizing: content) {
  textarea.auto-grow-field {
    field-sizing: content;
    resize: none;
  }
}
```

**Tailwind CSS**

Use `field-sizing-content` for `field-sizing: content` and `field-sizing-fixed` to retain the standard control size. [Tailwind CSS field-sizing](https://tailwindcss.com/docs/field-sizing)

```html
<label for="notes">Notes</label>
<textarea
  id="notes"
  name="notes"
  rows="3"
  class="box-border block h-auto w-full min-h-[5rem] max-h-[16rem] field-sizing-content resize-y overflow-y-auto supports-[field-sizing:content]:resize-none"
></textarea>
```

**Browser compatibility and Ant Design**

On browsers without support, `rows="3"` supplies the initial row count and leaves native vertical resizing and scrolling available. In supporting browsers, the CSS height limits govern content mode independently of `rows`. Check the actual versions of managed browsers and WebViews. [MDN browser compatibility](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/field-sizing#browser_compatibility)

With Ant Design, use a semantic slot supported by the installed version to apply the class to the native `textarea`, for example `<Input.TextArea rows={3} classNames={{ textarea: "auto-grow-field" }} />`. If older browsers also require automatic growth, enable the existing `autoSize` when the CSS property is unavailable. Use one sizing mechanism per field so there is a single source for height and scroll styles. [Ant Design Input](https://ant.design/components/input-cn)

**Choosing a container.** Use a dedicated page for tasks users need to open directly, revisit, or edit in full. Use a drawer for details or longer edits that benefit from keeping the list in view. Use a modal for short flows, short forms, and high-risk confirmation. A `Popconfirm` works when the object and impact fit in a concise confirmation at the row. Reuse the same form, validation, permissions, and submission logic when the task can open as either a page or a modal.

**Closing and submitting.** Check drafts through the same logic for Cancel, the close button, Esc, clicks on a dismissible backdrop, and in-app navigation. While saving, prevent duplicate submissions and switches to another edit target. Keep unrelated reading and browsing available. Drive a dialog's exit through `open` and use `afterClose` to release its state or resume the originating flow. Return focus to the trigger, or to the nearest appropriate target if the trigger was removed. For content in an isolated frame, coordinate close requests and focus restoration between the host and the embedded content. In a dangerous confirmation, focus the safe choice by default, state the object, count, impact, and reversibility, and name the actual action on the confirmation button.

| State | Presentation |
| --- | --- |
| Initial load | Distinguish page, section, and fill scopes. Use `Skeleton` when the structure is known and the shared loading state otherwise. Show one main indicator per loading region |
| Refresh | Keep loaded content, filters, and selections for the same authorized scope and query. For a temporary read failure, explain that the last available data remains on screen and handle stale values according to their actual freshness. Clear outdated results when the account, permission, scope, or query changes |
| No data, no results, or no access | Show the corresponding state and an available action. Offer to clear filters when search has no results. With insufficient permissions, show useful read-only information or a way back |
| Brief success or general information | Use the shared `Message` channel and deduplicate by operation ID. Keep frequent updates from generating repeated notices |
| Warning, failure, or a state needing attention | Use `Notification` or an inline `Alert`. Keep field validation, persistent blockers, and recoverable errors where they occurred |
| Accepted, in progress, partially successful, or awaiting verification | Keep a persistent state in the original control region, the list, or the task detail. Show check and execution results for each item in a batch. Update state from actual acknowledgments |

If a write result remains unknown after a network timeout or after a notice is dismissed, keep a way to check the original operation. Show success only after verification and leave retries of writes explicit. Allow users to leave pages that are only loading read-only data. Apply the appropriate navigation and verification rules to real drafts, accepted writes, and unconfirmed high-risk actions.

## 8. Workspaces and responsive layout

- On a standard full page, match the bottom inset to the side margins and the gap below the status bar. Apply it once, in either the host or the page. Keep that gap below the last item at the end of a scrollable page. Use the safe area inset if it is larger. Full-screen views and embedded cards follow their own viewport rules.
- Use a flexible content area for document-like pages such as search and settings. Real-time monitoring and operating consoles can reserve a fixed viewport where the task calls for it. Size specialized layouts to the actual container.
- When users need to compare views side by side on a wide screen, consider a fixed number of rows that extend horizontally. A card wall with variable card sizes can extend to the right on wide screens and downward on narrow ones. Retain card identity, data source, order, and user settings. Keep essential content and primary actions available as card spans shrink.
- Keep spacing symmetrical when the cards fill the canvas. Where a wide canvas has available space, offer one edit or add control. Use skeletons for actual loading. Give an empty canvas a clear first action.
- Give users clear entry points for viewing and editing layouts. Preserve card state when resizing or reordering. Scroll the affected card into view after adding, moving, or adjusting it with the keyboard.

## 9. Embedded modules and iframes

### Host and module layout

Let the host allocate space and draw the top bar, outer frame, header, and footer. Let the module adapt to its container and preserve mounted content, configuration, and input by stable instance ID. Instruments, video, and maps can fill the frame through a continuous height chain and apply aspect ratios within their own regions. Tables and forms take their natural height. Give tables their own horizontal scroll region and assign vertical scrolling to the layer that owns the content viewport. Let boundary containers shrink with `min-height: 0` and `min-width: 0`. When the host draws the card border, use a transparent embedded root and add fine internal dividers where needed.

Check essential status, primary actions, focus, and touch targets at the smallest supported card size. Put secondary readouts and infrequent settings in the associated details. Where a fixed or sticky header or footer covers content, reserve scroll and focus clearance based on its actual size. Keep received results accessible within the same authorized scope through resizing, reconnection, and temporary read failures.

### Theme, actions, and receipts

Use the host's semantic colors, appearance preferences, and motion settings. When a module uses the host bar, pass short plain-text titles, valid options, state, and action identifiers through a negotiated interface. Keep business actions on the module's existing handlers. Let the host render the common controls and avoid duplicating them inside the frame. When an optional capability is unavailable, offer a local action allowed by current permissions or explain the unavailable state. Verify scope, permissions, and action receipts against the current instance.

Keep dialogs, notices, and navigation tied to their originating frame and action. Coordinate focus restoration and draft handling on close or navigation. Keep emergency actions and original receipt verification available independently. Use receipts or explicit verification to determine the operation outcome. Preserve the instance when moving, resizing, or restyling a component. Give a failed module an inline recovery state and retain its configuration and verifiable receipts.

### Acceptance and size

Check the actual entry points for standalone pages and each embedded presentation. Cover themes, keyboard use, inner and outer scrolling, version source, minimum sizes, load failures, cross-frame focus, permission changes, and unknown results. Compare the cost of controls against the deployed runtime and distribution limits. Verify the final archive and composed document sizes. A constrained simple list can use a lightweight semantic table with headers, stable record IDs, keyboard scrolling, an empty state, and the necessary actions.

## 10. Motion, interface copy, and acceptance

- Start with 100ms for hover, press, and brief feedback, 200ms for component state changes, and 300ms for larger movements. Specialized overlays can have their own entrance and exit timings. Continue from the current position and allow interruption, cancellation, and reversal. Track the pointer directly during a drag. Let actions, navigation, and state update without waiting for decorative motion.
- Support reduced motion, reduced transparency, and forced colors. Keep names, descriptions, and focus available in compact, icon-only, zoomed, and narrow layouts. Prefer wrapping or local scrolling for long content. If a short label in a fixed-width space needs truncation, give users a focusable or operable way to read its full text. Start marquee scrolling only when the text actually overflows. Pause it when the page is in the background, the text is out of view, the pointer hovers over it, or it receives keyboard focus. Under reduced motion, keep it static and retain access to the full text.
- Keep the copy users need to complete a task the first time. Name the object, action, impact, and recovery path. Optional explanations may go in an accessible tooltip. Make required labels, field requirements, disabled reasons, and dangerous consequences available when needed. Remove duplicate headings, taglines, and explanations that repeat nearby content.
- Choose components using the installed dependency version, the page's actual runtime environment, and public APIs. When upgrading the library, review the changes and the affected callers. Apply design checks to the host, embedded pages, standalone extensions, and shared components. Check deprecated APIs, keyboard behavior, roles, focus, layout, and feedback.
- For acceptance, check light and dark themes, narrow screens and zoom, keyboard navigation, focus restoration, table expansion and collapse, drag and non-drag reordering, long text, empty states, loading, refresh failures, disabled controls, and unknown results. In the shell, check icon positions and heading heights in both sidebar modes, the workbench object title and navigation spacing, access to the sidebar toggle and version entry, default hover behavior, highlight continuity during rapid navigation, distinct active and focus states, icon animation timing, and account placement. Review layout and motion in the running interface and use code checks for statically verifiable usage.

### Information hierarchy and separators

Do not join different kinds of information with a middle dot. A spaced ` · ` or a lone `·` forces status, source, action, consequence, timestamps, and whole sentences onto one line. Screen readers announce each part, and a wrapped line keeps a stray symbol at its start. Layer the information as follows. Preserve literal external protocol inputs at the parsing boundary.

| Relationship | Layout | Practice |
| --- | --- | --- |
| Short discrete attributes and a brief main text | Compact single line | Show each attribute as a neutral or semantic tag in `.tag-row`, such as 可更新, 本地归档, or arm64, followed by the brief text |
| Main status or action with an explanation, consequence, warning, or time | Primary and secondary lines | Put the status tag and main text on the first line. Use `MetaStack` for the second line in 12px secondary text. Use the warning color for consequences and the danger color for failures |
| Short attributes with a long explanation or many targets | Single line plus a second line | Put the status tag, attribute tags, and brief targets on the first line and the long explanation or target list on the second |
| Dialog, drawer, and detail titles | Action or topic first | `DialogTitle` sets the action or topic at weight 600 and follows it with the target object in secondary text after an 8px gap. Move a long object to its own line. Use the monospace face for file names and identifiers |
| Select options | Name, identity, and status | Pass `OptionItem` to the `optionRender` of `Select`. Let the name fill the space on the left. Align the secondary identity and status tag to the right. Check each label for overflow separately. Use an optional second line for details. Use `OptionLabel` for the selected value so the identity and status stay on its line. Group longer lists by object and use `prefix` for a fixed prefix |
| Feedback and failure details | Layered | Write `Message` text as a sentence. Put the subject in the `title` of a `Notification` and the source and details in its `description`. In a failure list, place the identifier on the left and the reason on the right of each row, or join them with a colon |
| Peer metadata values | Thin rule | `InlineMeta` draws a 1px rule in CSS and leaves no rule at the start of a wrapped line. Screen readers and copied text get plain spaces only. Use the `space` separator, which keeps gaps only, when a value holds a link or button |
| Chinese counts, legends, and shortcuts | Natural punctuation and real glyphs | Separate counts with commas or parentheses, draw legends with real color dots or icons, and mark shortcut keys with `<kbd>` |

Use the compact line while attributes stay within 6 characters, the main text stays within 16 characters, and no warning sentence is involved. Use two lines once an explanation, consequence, warning, or timestamp goes beyond that range, or when the main content is itself a status tag. Write confirmation questions as plain sentences and quote the object, as in 删除“声纹驱动”？. When a name and its scope are stored apart, combine them in the accessible name in natural order, as in 边缘 Agent（orin-1）. Selectors that accept plain text only, such as declared top bar items and native selects, use the same order; paired resolution and frame rate values read as `1280 × 720 @ 30 FPS`.

### Chinese punctuation and quotation marks

Interface copy, prompts and reports that the backend returns to the front end, driver messages, and current documentation follow GB/T 15834—2011. Quote Chinese text inside strings with curly quotes, and keep ASCII quotes for JSX attributes and string delimiters. Preserve literal external protocol inputs at the parsing boundary.

| Punctuation | Use | Do not use | Half-width stays |
| --- | --- | --- | --- |
| Quotation marks | Curly double quotes `“”`, and curly single quotes `‘’` inside a quote | Corner brackets `「」` and `『』`, and straight quotes in Chinese sentences | Skip the quotes when a tag, secondary title, or monospace text already sets the name apart |
| Parentheses | Full-width `（）`, as in `朝向（rad）` | Half-width parentheses in Chinese context | Code, URLs, regular expressions, commands, and array notation such as `[x, y, yaw]` |
| Comma, semicolon, colon, question mark, exclamation mark | Full-width `，；：？！` | Half-width `,` `;` `:` `?` `!` directly next to Chinese characters | Times such as `08:30`, ratios such as `4.5:1`, URLs, and command-line options |
| Ellipsis and dash | `…` for progress, `……` for an omission, `——` as a dash, `—` for a missing value | Three dots `...`, and `--` as a dash | Long options such as `--host-id` and CSS variables such as `--border` |
| Range connector | `至` or `–`, as in `1 至 100` and `1–100%` | Mixed half-width `~` and `-` | Formats that validation requires users to type literally, such as the range `0~100` |

Leave one half-width space between Chinese characters and English words or numbers, as in `共 12 项` and `4 MiB`. Add no space around full-width punctuation, and keep `%` and `°` next to the number.

[Ant Design Table](https://ant.design/components/table-cn) · [Ant Design Listy](https://ant.design/components/listy-cn) · [Ant Design Modal](https://ant.design/components/modal-cn) · [WCAG 2.2 Contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG 2.2 Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)

## Local skins and control ownership

Import `PlatformTheme`, `SkinScope`, `platformThemeVariables` and `skinDefinition` from `manager-ui/theme`. Use one PlatformTheme per document. For comparisons or independent displays use `<SkinScope mode="light" variables={platformThemeVariables("light", accent, skin, null, effects)}>…</SkinScope>`. Popups belong to the trigger scope. Local previews never write user preferences. Use fixedMode, accents and effects from the edited skin to show settings.

Controls own keyboard, focus and interaction semantics. The closest skin supplies materials and motion. Register visual exports in `theme/families.ts` and add catalog examples. Run `npm run ui:test` for exports and nesting. Review overlays, narrow layouts, contrast, reduced motion and forced colors visually.
