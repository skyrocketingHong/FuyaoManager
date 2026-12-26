export { observeEntrances, isEntranceAnimation } from "../motion/entrances";
export { surfaceMotion, surfaceSelector, anchor, clickOrigin } from "../motion/surfaceMotion";
export {
	presets,
	kinds,
	defaults,
	motion,
	motionNames,
	parseMotion,
	serializeMotion,
	spring,
	linear,
	curve,
	timing,
	stagger,
	standard
} from "../motion/motionTokens";
export type { Kind, Motion } from "../motion/motionTokens";
export { scrollHorizontallyOnWheel } from "../motion/scrollWheel";
export { scrollFadeEdges, observeScrollFade, observeScrollEdges } from "../motion/scrollFade";
export { LoginAurora } from "../motion/LoginAurora";
export { mountAurora } from "../motion/aurora-playback";
export { LoginCaption, LoginHeading } from "../motion/LoginText";
export { createLoginWaveEngine, computeLoginWaveViewport, resolveLoginWaveOrigin } from "../motion/loginWave";
export type { LoginWave, LoginWaveDestination, LoginWavePointer } from "../motion/loginWave";
