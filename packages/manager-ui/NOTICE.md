# manager-ui notices

The component, layout, motion, operation-bar, theme and style sources were extracted from the robot-platform `libraries/ui` workspace and from shared UI components in FuyaoManager. This package (`packages/manager-ui`) is now their canonical maintenance source. The pure calendar, recurrence, scoped-read and connection-state helpers under `src/core/` were copied from robot-platform `libraries/core` with their original logic preserved. Pure domain types and row contracts originate from the same workspace.

Runtime and peer dependencies retain their own licenses. License texts are in `licenses/`:

- [React](https://github.com/facebook/react) and [React DOM](https://github.com/facebook/react) — MIT ([licenses/react.txt](licenses/react.txt))
- [Ant Design](https://ant.design/) (`antd`) — MIT ([licenses/antd.txt](licenses/antd.txt))
- [clsx](https://github.com/lukeed/clsx) — MIT ([licenses/clsx.txt](licenses/clsx.txt))
- [lucide-react](https://lucide.dev/) — ISC ([licenses/lucide-react.txt](licenses/lucide-react.txt))
- [tyme4ts](https://github.com/6tail/tyme4ts) — MIT ([licenses/tyme4ts.txt](licenses/tyme4ts.txt))
- [@js-temporal/polyfill](https://github.com/js-temporal/temporal-polyfill) — ISC ([licenses/temporal-polyfill.txt](licenses/temporal-polyfill.txt)); its dependency [JSBI](https://github.com/GoogleChromeLabs/jsbi) — Apache-2.0 ([licenses/jsbi.txt](licenses/jsbi.txt))
- [@ant-design/plots](https://github.com/ant-design/ant-design-charts) — MIT (optional peer dependency for the `./charts` entry)
- [fuyao-decorations](https://github.com/skyrocketingHong/FuyaoDecorations) — optional peer dependency providing calendar helpers for `CalendarIntervalEditor`

License names in the list above are metadata summaries; the verbatim files in `licenses/` are authoritative for the copied license texts. Hosts are responsible for their own icon sets, fonts and brand assets; this package does not bundle Kubai or Simple Icons data.

The login wave uses the host's distortion-waves 0.1.0 renderer and adapts its vertical wave field for compositing live documents. Copyright (c) 2026 Jakub Antalik, [MIT](licenses/distortion-waves.txt).

The Navy Tech header adapts the polyline coordinates of [DataV-React Decoration5](https://github.com/DataV-Team/DataV-React/blob/master/src/components/decoration5/index.js) (source blob c03e085d276a36b074a43ffd7f611a72decca09f). Copyright (c) 2019-present, DataV-Team. [MIT](licenses/datav-react.txt). The responsive SVG, signal timing, markers and integration are modified. The notice travels in the SVG metadata as well.

## Glasswork

The liquid glass skin adapts lens.js, adapt.js, refract.js and the six procedural
WebGL scenes from [Glasswork](https://github.com/kubai087/glasswork/tree/4f0b6744b898b3a9b98fbd913ab24fdb83c53162)
by Kubai087, under the [MIT License](licenses/glasswork.txt). The adaptation adds
resource disposal, frame limits and scoped rendering. No Apple wallpapers,
external photographs, playground UI or runtime network requests are included.
