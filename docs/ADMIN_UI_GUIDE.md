**English** | [简体中文](./ADMIN_UI_GUIDE_ZH.md)

# Management Console UI and Interaction Guide

This guide applies to web management consoles whose main tasks are finding, comparing, configuring, reviewing, and monitoring records. Use neutral surfaces, fine borders, and a clear type hierarchy so users can scan information quickly, predict the effects of actions, and recover their state.

## 1. Visual foundations

### Color and hierarchy

- Define semantic tokens for the page background, panels, table headers, overlays, primary text, secondary text, dividers, control borders, and focus indicators. Use surface color, spacing, and fine borders to establish hierarchy in ordinary content. Reserve shadows for surfaces outside the document flow, such as dialogs, menus, and notifications.
- Map the brand color to separate roles for fills, text on fills, link text, selected backgrounds, and focus outlines. Check contrast against the actual background for each role. Derive a suitable color for each role from the brand color.
- Give success, warning, danger, information, and neutral states independent semantic colors. Keep their meaning consistent when the brand color changes, and express each state in text as well. Use warning for a paused task or a manual stop that needs attention, danger for an execution error, and neutral for normal idle or routine deactivation.
- Keep the same semantics and information hierarchy in light and dark themes. Follow the system setting by default and allow a personal override. Use at least 4.5:1 contrast for normal text and 3:1 for large text as defined by WCAG. Check essential control boundaries, focus indicators, and state markers against non-text contrast requirements.

### Type scale, density, and shape

| Role | Compact desktop starting point | Usage |
| --- | --- | --- |
| Type scale | 12px labels, 13px secondary text, 14px body text, 16px section titles, 20px page titles | Use hierarchy and spacing to increase density while keeping body text and labels legible |
| Font weight | 400, 600 | Use 400 for most body text and labels. Use 600 for headings, table headers, key readouts, and the current navigation item |
| Spacing | 4, 8, 10, 12, 16px | Assign tokens to icon-to-label gaps, controls in the same row, and space inside and between panels. Start by removing duplicate headings, borders, and unnecessary gaps |
| Controls | Start with 32px toolbar buttons and 16px action icons | Keep action labels legible. Give primary touch actions a target of at least 44px |
| Corner radius | Three tiers for tags, controls, and panels | Share one radius scale. Provide standard rounded corners as a fallback for continuous corners. Preserve the outlines of circular avatars, status dots, and capsule ends |

Draw a single border around each control where a boundary is needed.

### Concentric corners for nested surfaces

Identify the outer contour the inner surface actually sits against, such as a card, dialog, or drawer. Specify the outer shape and its radius source, the actual inset, the minimum radius, and whether the corners share a radius or are set individually. A component that sits away from the outer contour uses the semantic radius for its own role. Tags, standard controls, and large surfaces use the shared 6px, 12px, and 20px tokens respectively. [Shared surface styles](../frontend/src/styles/surface-geometry.css)

When the outer contour is known and the inset is equal on adjacent sides, use `max(minimum radius, outer radius - actual inset)` to calculate the inner radius on the web. Use a `0px` minimum where square corners are acceptable, such as the thumb of a segmented control. For a panel that sits against a lower or side edge, set corners individually where needed. Match the corners that correspond to an outer corner and use the component's own semantic radius elsewhere. When the design calls for symmetry, use a shared radius and check the clearance on each edge.

Use `border-radius` to set the radius and provide a standard rounded fallback. Use the project's `corner-shape` styles for continuous contours. Specify the curve separately through Figma's corner smoothing. Visually check the transitions in centered and edge-aligned layouts at narrow and wide widths, with both continuous corners and the standard rounded fallback.

### Spacing between buttons and tags

Set spacing between adjacent items with the group's `gap`. Use `--control-gap` (8px by default) for groups of standalone buttons and groups that mix buttons and tags. Use `--tag-gap` (4px by default) for groups of read-only tags such as roles or statuses. Derive both tokens from the shared spacing scale. Reset the default margins on tags within a group and use container padding for space at the ends.

Measure the gap in CSS pixels between the outer borders of adjacent items. For a row of `n` visible items (`n ≥ 1`), the occupied width is `Σwᵢ + (n − 1) × gap`, where `wᵢ` is an item's border-box width and `gap` is the column gap. Disabled buttons, loading buttons, and buttons with tooltip wrappers each occupy one slot.

Let ordinary groups wrap at the available width and use the same token for row and column gaps. Use a 4px row gap when a compact card header wraps. Fixed single-line top bars can scroll horizontally within their own regions. Segmented controls, split buttons, and inputs with attached buttons keep their component layout and occupy one slot in the surrounding group.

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

From top to bottom, a desktop sidebar contains the brand, the current workspace or object, an overview or back link, grouped navigation, and footer information. Give the grouped navigation its own scroll area and keep the shell height and footer alignment stable when the page changes. Use real links for overview, back, and addressable menu destinations so users can open them directly, use browser Back, or open them in a new tab. Use distinct icons for the current object and its overview link so both remain recognizable in the rail.

Place any environment label and copyright information above the signed-in account button. Keep the account button outside the scrolling navigation. In expanded mode, show the account icon and sign-in name. In icon-rail mode, retain a centered account icon and accessible name. Mouse or keyboard activation opens the account menu upward, aligned to the leading edge. Keep account actions in this menu. Use the environment label to identify the current environment. Give the software version its own fixed entry at the far right of the top bar.

| Desktop shell baseline | Dimensions and behavior |
| --- | --- |
| Sidebar width | 208px expanded and 52px in icon-rail mode |
| Navigation row | Overview, back, and other navigation links share a row height. Use 40px on desktop, at least 44px with a coarse pointer, and an 8px radius for the selection background |
| Menu alignment | Center the 24px icon slot 26px from the leading edge. Leave 8px above and below the divider between fixed links and the menu |
| Group headings | Use a 36px heading area in both modes. Show one line in the expanded sidebar and hover preview. In icon-rail mode, split headings of 4–6 Chinese characters into lines of 2 + 2, 2 + 3, or 3 + 3. Allow up to two lines for other headings |
| Top bar and controls | 36px top bar with the controls resting on its bottom edge, so they keep the workspace inset to the content below; 32px standard controls and capsules, 12px horizontal padding, and 8px between controls on the same row |

Keep the icon rail collapsed on hover by default. Offer tooltips on hover and keyboard focus while only icons are visible, and close them when the labels expand. When users enable hover to expand in personal appearance settings, a desktop mouse can open a temporary preview. Pressing Escape closes it. Retain the current location, accessible names, and visible keyboard focus in both modes.

Keep icon centers on a fixed axis and row heights consistent across expanded and icon-rail modes. Align the brand, current object, and account marks to that axis. Reveal labels in place on expansion and retain the current object's icon and group headings on collapse. Give menu and account controls a full-row hit area, inset the selection background, and mark the boundary to the main content with a thin divider.

On desktop, place the sidebar toggle at the leading edge of the top bar, outside the page tools' scroll area. Keep company branding in the sidebar. Center the company mark in the icon rail and show the wordmark with vertical and leading padding when expanded. Transition the sidebar space and the content edge together with about 300ms of ease-in-out timing, and fade labels over about 150ms. Let a quick reversal continue from the current width and update keyboard focus and selection immediately. On narrow screens, keep the left icon rail fixed, hide the toggle and disable hover expansion. Scroll the main content independently beside the rail and restore the desktop sidebar preference when the viewport widens. Switch the layout directly when the system requests reduced motion.

When navigating between ordinary desktop pages, keep the sidebar and top bar mounted. Fade the main content out over 100ms and in over 200ms, including when using Back or Forward. Switch the main content instantly when switching query-driven tabs within a page, during a sidebar hover preview, on narrow screens, and with reduced motion. If navigation removes the focused element, move focus to the named main region. When a page fails to load, offer an in-place retry or a link to the overview within the same shell.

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
| Short view or mode switcher in the top bar | Use the effective controlled value and keep native radio-group semantics. For a route-driven switch, derive the value from the current route | Use the built-in `Segmented` selection thumb |
| Switching between related content panels | Let the open panel determine `activeKey`. Retain the selected semantics and the link between the tab and its panel | Use the built-in underline for line-style `Tabs` |

Use a separate 2px visible outline for keyboard focus. Update the active weight and accessible state together when the route or panel changes. When horizontal space is tight, scroll within the corresponding region until the active tab is fully visible. In forced colors mode, keep a clear selection marker and a distinct focus indicator.

Subtract the actual inset from the track radius to derive the inner radius of a segmented control. Selected items, the moving thumb, and hover and press backgrounds share that inner contour.

**Moving sidebar indicator.** Share one highlight behind the links in each navigation group. When the active item changes, move the highlight from its current rendered position to the target along the menu, starting with `transform 200ms ease-in-out` for gradual acceleration and deceleration. Match the row's actual bounds and clip the highlight to the visible scroll area. During rapid switches, follow the latest target from the current position. Align directly on initial load, when no previous position exists, or when the change comes from scrolling, collapsing, resizing, or switching to another menu group. Under reduced motion, place the highlight on the active item immediately. Keep the highlight out of pointer input and the accessibility tree. Prefer built-in indicator animations for tabs and segmented controls.

### Top bar item order

The top bar keeps navigation, filters, and page actions on the left. It keeps status and shortcuts to details used across tasks on the right. Omit entries that do not apply and preserve the relative order of the remaining entries.

| Region | Left-to-right order | Usage |
| --- | --- | --- |
| Left | Sidebar toggle → location and scope switcher → page tabs or views → search and filters → primary and secondary page actions | Keep the desktop toggle outside the scroll area. Omit breadcrumbs when the sidebar already makes the location clear. Keep row actions in the row and show bulk actions when a selection exists |
| Right | Current workspace or system status → pending items → shortcuts for the current object → secondary task capsules for the page or workspace → version entry | Show entries that are useful and authorized in the current scope. On ordinary pages, the version entry may be the only item |
| Fixed rightmost entry | Source name and monospace version, 12px | Keep it at the end of the capsule area in the same position across pages. On activation, show the current page source, application version, and relevant build identifiers. Make the full values copyable |

Keep the bar on one row within the available workspace width. Reserve space for the right-hand capsules, reducing secondary capsules to named icon buttons when needed. Give the left-hand tools the remaining width and scroll them horizontally when they overflow. Map vertical mouse-wheel movement over the tools to horizontal scrolling while there is more content in that direction. Preserve horizontal trackpad gestures, touch scrolling, keyboard access and browser zoom. Give high-risk actions that require immediate access a dedicated entry.

Keep the application shell mounted during in-app navigation. Update the sidebar contents, page actions in the top bar, and the workspace for the current route. Limit any route cross-fade to the workspace, with a direct switch where the animation could cover a sticky or floating control.
### Backgrounds and scroll edges

Let ordinary management pages fill the available width. Apply aspect ratio constraints within the relevant areas for video, maps, and specialized observation views. Use a continuous theme surface for the shell and define the boundaries of local content backgrounds. Keep optional animated backgrounds below the content and outside pointer and keyboard interaction. Prefer continuous movement and show a static frame when reduced motion is enabled.

A fixed top bar and a bottom scroll edge can share the same progressive blur, mirrored by direction. Draw the blur on a separate overlay and mask the backdrop layer so content stays interactive. Use the workspace layout to provide consistent space after the last section. Keep ordinary content in the workspace's vertical flow so the gap remains visible after scrolling. Full-height editors can use their own scrolling panes and reach the viewport edge. Let each edge fade in while content extends beyond it and fade out at the boundary. A change in scroll direction can reverse the transition immediately. Recalculate the edges after a batch loads and switch instantly under reduced motion. Keep the top fade continuous and extend it only a short distance past the bar. Place interactive controls and sticky headings above the decorative blur. When a transparency slider expresses opacity, 0% is clear and 100% is fully tinted at the edge. Use shared appearance values for related backdrop effects and check control legibility across the range. Use solid surfaces and clear boundaries where needed under reduced transparency or forced colors. A sidebar can use a single low-radius blur and a fine divider. Prefer the browser and system's default scrollbar behavior.

### Platform decoration overlay

Show festival illustrations over eligible management pages and the sidebar, below dialogs and feedback. National Memorial Day grayscale covers the entire page, including dialogs. Keep decorations out of pointer hit testing, keyboard focus and the accessibility tree. Snow may respond to mouse drags over unused page space while controls retain their usual behavior. Hide decorations under forced colors and show only static effects under reduced motion.

Show the schedule when at least one effect is available. Table order runs from the bottom layer to the top. When rows have reorder handles, omit the position column. Show every available effect with an enabled, matching rule. If several rules match the same effect, draw it once at its first matching position. Users can enable, edit, delete, drag or directly reposition rules. The top bar pauses and resumes all decorations for the session.

Keep the schedule table collapsed by default with its rule count and add/import actions visible. In the expanded table, let users combine text search with enabled state, effect and schedule type. Keep editing and deletion tied to the original rule and offer reordering in the full list. The panel heading and column headers scroll with the page.

Group the selected effect’s holiday, season and time-of-day presets above the general schedule rules. Each preset declares whether it belongs in the default schedule. Import all presets appends any missing choices and preserves existing rows, edits and ordering. Offer each solar term by name. A solar-term rule matches its single calendar day each year and uses the date for that year. Use the same calendar interval for date-based presets and custom schedules. Match Gregorian dates, lunar dates (including leap months), the Qingming solar term and Lunar New Year’s Eve in the browser’s local time. An interval specifies the number of days, an optional start time on the first day and an optional end time on the last day. Annual repeats use a month and day or a named festival, monthly repeats a day of the month, weekly repeats a weekday, and daily repeats a time window. Daily, weekly and monthly repeats can be restricted to a month. A finite repeat count includes the first occurrence on or after a separate Gregorian start date. Start times are inclusive and end times are exclusive. Omitting the end time includes the entire final day. Keep existing seasonal, overnight and one-time rules usable.

## 3. Choosing Ant Design components

For new interfaces and remediation of existing ones, apply this guide to host pages, embedded modules, standalone extensions, and driver pages and widgets. Review each actual entry point and refactor the parts that diverge from the guide. Check the latest stable Ant Design release and its current design and component documentation. Use the latest suitable public, non-deprecated APIs supported by the actual runtime. Verify affected consumers before upgrading a dependency. In a constrained or isolated runtime, use the shared or native control that meets the same interaction requirements and verify the bundle limits, accessibility, permissions, and operation feedback.

### Modern Web Guidance

Before adding or changing a web interface, CSS layout, motion, or browser interaction, look up the user-facing behavior in the latest Modern Web Guidance. Search for one concrete capability at a time with a short English query. Retrieve a matching guide in full, then check MDN, the specification, and support in the target browsers, including any embedded WebViews. Adopt applicable modern browser features with the fallbacks the target runtime requires. Reuse component libraries or shared controls where they meet the requirements. [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance)

```sh
npx -y modern-web-guidance@latest search "auto grow textarea"
npx -y modern-web-guidance@latest retrieve form-fields-automatically-fit-contents
```

Choose a compatibility strategy for the actual browser support policy. Use Baseline as a reference. When a capability is newer than the target environment, keep a usable basic interaction and enable the enhancement with `@supports` or the relevant API feature check. Add a fallback implementation when the basic interaction falls short of the product requirements. See the [auto-growing text area example](#text-areas-that-grow-with-their-content) for `field-sizing`.

Use `Temporal` for browser date and time logic. Initialize one runtime per application. Reuse native `globalThis.Temporal` where available and load a bundled compatibility module when needed. Use `Instant` for stored timestamps and ordering, `PlainDate` and `PlainTime` for calendar dates and wall-clock times, and `ZonedDateTime` for operations in a specific time zone. Make the interpretation of inputs without offsets explicit. Keep any calendar library required by a UI control at that control's boundary. [MDN Temporal](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal)
Use existing shared components for domain-specific flows. Choose Ant Design primitives by the task the user needs to complete. Keep native semantic elements for links, document sections, and native keyboard behavior.

| User task | Component | Usage |
| --- | --- | --- |
| Compare records across common fields | `Table` | Use named columns and a stable business `rowKey`. Let the table own column widths, sorting, fixed headers, and horizontal scrolling |
| Browse attachments, members, or ordered items | `Listy` | Show each item's name, status, and relevant actions. Add sorting behavior when order matters |
| Switch between mutually exclusive views in the same area | `Segmented` | Use for a small set of short, single-select options. Use links for page navigation and `Tabs` for related content panels |
| Choose an object or parameter | `Select`, `Radio.Group`, `Switch` | Use searchable `Select` for longer option lists and object selection, radio buttons when a small set of options needs to be visible together, and a switch for a clear binary setting |
| Read structured details or complete a form | `Descriptions`, `Form.Item` | Use visible, associated labels and consistent validation. Keep formats, units, and errors close to the input. Show raw payloads only where users need to view or edit raw data |
| Select or upload a file | `Upload` | Reuse file selection, type handling, and state display. When users switch files in quick succession, let only the current file update the preview and validation. Distinguish selection, upload, acceptance, and successful application |
| Act on a row or from the page header | `Button`, `Dropdown` | Keep the primary action visible. Group secondary or infrequent actions in a More menu as needed. Use a shared button wrapper that exposes why the action is disabled |
| Change appearance | `Segmented`, `ColorPicker`, `Select`, `Slider`, `Switch` | Choose controls for light and dark mode, accent color, background style, transparency, and behavior toggles. Give the slider a visible label and value |
| Pause the current flow for a short task | `Modal`, `Popconfirm`, `Drawer` | Choose the container by scope and risk. Reuse existing forms, validation, and action handlers |

Use `ConfigProvider` to map shared semantic CSS variables to Ant Design tokens. Use `App.useApp()` for messages, notifications, and programmatic confirmations so they inherit the current theme, locale, and overlay context. Prefer supported, non-deprecated APIs in the installed version, theme tokens, and public semantic `classNames` and `styles`. Share equivalent controls and global notification containers across pages, and avoid selectors that depend on private DOM structure.

Use the default-size `Switch` and the shared theme in forms and tables. Keep the pill track, round thumb, keyboard focus, and disabled state. Place the setting label outside the track and associate it with the control. Convey state through thumb position, theme color, and the accessible state. Place any essential consequences or disabled reasons beside the switch.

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

## 5. Drag-and-drop reordering

- Enable drag and drop when order affects the task. Use a dedicated, focusable handle that announces its label and current position. Keep links, inputs, and delete buttons independently operable. Once a sortable component is in place, remove always-visible Move up and Move down buttons from each row.
- In tables with editable row order, place a dedicated drag handle in the leftmost column. Align it with the data rows and keep it reachable during horizontal scrolling. Start row dragging from the handle and leave switches, inputs, links, and other row actions independently operable.
- Support mouse and touch drag, plus keyboard pickup, move, drop, and cancel. Provide a single-pointer way to reorder without dragging, such as opening the same handle and choosing “Move to position N.” Announce the current item, target position, drop, and cancellation to screen readers.
- Track the dragged item by its stable business ID and keep valid drop targets available. Follow the pointer directly and reorder the preview only after crossing a valid target. Keep focus on the item after the drop. Allow cancellation during the drag and restore the preview when canceled.
- In a multi-item editing flow, record the order in the draft and submit it on an explicit Save. When reordering applies immediately, state the outcome and restore the previous order or offer a retry if the server rejects the change. Submit the business operation once the gesture commits.

## 6. Shared cards, readouts, and status capsules

**Standard panels.** Give one container responsibility for the frame, heading, status, metadata, and loading state. Put the title and actions in the same header and let actions wrap individually as space runs out. A monospace version can follow the status. Keep the header in the document flow by default. Use a sticky header only when the panel owns a vertical scroll area, and keep the first row and keyboard focus visible. Let content grow to its natural height and give the table control of its column widths and horizontal scrolling. The shared component owns presentation and common interactions. Its caller owns the data, permissions, and business results.

**Workspace cards.** Let the host draw the outer frame and keep the root surface of embedded content transparent. Add dividers between internal sections where needed. Place frequent actions and status in the header. The title and, where required, a monospace version can sit in small type at opposite ends of the footer. Scrolling content can pass beneath a translucent footer. Keep the boundary visible when the content stops. An empty header takes up no fixed height. Use the same state vocabulary for loading, no data, errors, and actual progress.

**Readouts and identifiers.** Standardize the label, value, and unit of numeric readouts. Use monospaced digits for changing values and reserve space for the sign, integer, and decimal components in the expected range. Keep the label column aligned when a value sits beside a label. Distinguish missing and stale readings from a measured zero. Use shared monospace styling for versions, IDs, digests, and request identifiers. Give users a way to see or copy the full value. When comparing versions, show the current version, target version, and status. Use the danger color and explain the difference when a discrepancy needs action. Use an information or neutral cue for routine updates.

**Status capsules.** Use right-side capsules for compact summaries that users need to scan regularly and can expand in place, such as the current object, a pending count, or an active task. Use a `StatusTag` or text to display a read-only status. Use standard page controls for search, filters, refresh, and ordinary one-time actions. Show a pending-items shortcut when its management page needs a persistent entry or when pending results exist. Show a secondary task capsule only when the task is relevant and actionable in the current workspace.

Give each object one capsule. Order its content from left to right as the object icon, a short title or core status, and any essential frequent actions. Open the existing detail view from the icon or summary button. When one object has several genuinely frequent actions, place a small number of controls in the same frame. For mutually exclusive business states, use the same location for the available next action, such as “Pause” or “Resume.” Use the existing page or dialog for complex editing, multistep flows, and dangerous confirmations. Keep emergency actions independently available. Start with a 32px-high capsule with semicircular ends and a 32 × 32px icon-only state. Expanding or collapsing preserves the session, current input, focus, and pending operation results.

**Capsule state transitions.** Let the existing control’s state drive its shape. Keep its hit area and overlay anchor stable while the visual surface changes width, height, and radius. Show animated loading feedback only while the operation is pending, with a readable status in the details. Update the state immediately when the result arrives and let the transition continue from the current shape. Under reduced motion, switch shapes immediately and use static loading feedback. [FuyaoManager’s version capsule](./UI_REFERENCE.md#version-capsule-state-transitions)

**Anchored overlays and progress.** Expand a detail overlay from its trigger and return it there on close. Reuse content already available on the page. Fall back to a separate overlay if the connected overlay lacks space or the join geometry is unsuitable. When progress follows a control's inner border, align it concentrically with the outline, base it on actual progress data, and provide text. Use `Progress` for determinate progress. Effects such as `BorderBeam` may indicate activity alongside a static state and accessible text. Keep decorative layers out of the input path.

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
- Match a record across pages, lists, and overlays using a stable identifier or the existing node. Commit the new state immediately, then use the measured translation and scale to connect the two positions. Keep exit visuals out of the focus order, accessibility tree, and input handling. Clear them when the session, permissions, or content scope changes. Settle immediately when the viewport, zoom, or responsive breakpoint changes. Use an opacity transition of about 150ms for suitable changes under reduced motion.
- Support reduced motion, reduced transparency, and forced colors. Keep names, descriptions, and focus available in compact, icon-only, zoomed, and narrow layouts. Prefer wrapping or local scrolling for long content. If a short label in a fixed-width space needs truncation, give users a focusable or operable way to read its full text. Start marquee scrolling only when the text actually overflows. Pause it when the page is in the background, the text is out of view, the pointer hovers over it, or it receives keyboard focus. Under reduced motion, keep it static and retain access to the full text.
- Keep the copy users need to complete a task the first time. Name the object, action, impact, and recovery path. Optional explanations may go in an accessible tooltip. Make required labels, field requirements, disabled reasons, and dangerous consequences available when needed. Remove duplicate headings, taglines, and explanations that repeat nearby content.
- Choose components using the installed dependency version, the page's actual runtime environment, and public APIs. When upgrading the library, review the changes and the affected callers. Apply design checks to the host, embedded pages, standalone extensions, and shared components. Check deprecated APIs, keyboard behavior, roles, focus, layout, and feedback.
- For acceptance, check light and dark themes, narrow screens and zoom, keyboard navigation, focus restoration, table expansion and collapse, drag and non-drag reordering, long text, empty states, loading, refresh failures, disabled controls, and unknown results. In the shell, check icon positions and heading heights in both sidebar modes, access to the sidebar toggle and version entry, default hover behavior, highlight continuity during rapid navigation, distinct active and focus states, icon animation timing, and account placement. Review layout and motion in the running interface and use code checks for statically verifiable usage.

[Ant Design Table](https://ant.design/components/table-cn) · [Ant Design Listy](https://ant.design/components/listy-cn) · [Ant Design Modal](https://ant.design/components/modal-cn) · [WCAG 2.2 Contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG 2.2 Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
