export interface IconLayer {
	path: string;
	motion?: string;
	origin?: string;
}

function part(path: string, motion?: string, origin?: string): IconLayer {
	return { path, motion, origin };
}

const page = 'M6 3.5h8l4 4v11.75a1.25 1.25 0 0 1-1.25 1.25H7.25A1.25 1.25 0 0 1 6 19.25zM14 3.5v4h4';
const picture = 'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z';
const head = 'M15 6.75a3 3 0 1 1-6 0 3 3 0 1 1 6 0z';
const shoulders = 'M5 20v-1.75a7 5.25 0 0 1 14 0V20';
const circle = 'M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0z';
const panel = 'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5zM3.5 8.5h17';
const codeBrackets = 'M8.5 7 3.5 12l5 5m7-10 5 5-5 5';
const listLines = 'M9.5 6h10m-10 6h10m-10 6h10';
const headingMark = 'M4.5 6v12m8-12v12m-8-6h8';
const dot = (x: number, y: number) => `M${x - .5} ${y}a.5 .5 0 1 1 1 0 .5 .5 0 1 1-1 0z`;
const numberMotion = 'translateY(-2px)';
const heading = (numberPath: string) => [part(headingMark, 'scaleY(1.12)'), part(numberPath, numberMotion)];

// A hollow silhouette and its independently moving details share a single optical grid.
export const iconDefinitions = {
	albums: [
		part('M3.5 15V5a1.5 1.5 0 0 1 1.5-1.5h12', 'translate(-1px, -1px)'),
		part('M8 7h11a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H8a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 8 7zm-1 10 3.8-4 2.6 2.6 2.8-3.2 3.8 3.6m-3.25-6.25h.1', 'translate(1px, 1px)')
	],
	arrowDown: [part('M12 4v15m-5.5-6 5.5 6 5.5-6', 'translateY(2.5px)')],
	arrowLeft: [part('M20 12H5m6-5.5L5 12l6 5.5', 'translateX(-2.5px)')],
	arrowUp: [part('M12 20V5m-5.5 6L12 5l5.5 6', 'translateY(-2.5px)')],
	bold: [part('M7.5 4.5h5a3.75 3.75 0 0 1 0 7.5h-5V4.5zm0 7.5h6a3.75 3.75 0 0 1 0 7.5h-6V12z', 'scaleX(1.15)', 'left center')],
	check: [part('m4.5 12.5 4.75 4.75L19.5 7', 'scale(1.16)')],
	chevronRight: [part('m9 5 7 7-7 7', 'translateX(2.5px)')],
	chevronsUpDown: [part('m7.5 9 4.5-4.5L16.5 9', 'translateY(-2px)'), part('m7.5 15 4.5 4.5 4.5-4.5', 'translateY(2px)')],
	code: [part('M9 6.5 3.5 12 9 17.5', 'translateX(-1.5px)'), part('m15 6.5 5.5 5.5-5.5 5.5', 'translateX(1.5px)')],
	code2: [part(codeBrackets, 'scaleX(1.1)'), part('m13.7 5-3.4 14', 'rotate(-6deg)')],
	copy: [
		part('M4 16V5.5A1.5 1.5 0 0 1 5.5 4H16', 'translate(-1px, -1px)'),
		part('M9 8h9.5A1.5 1.5 0 0 1 20 9.5V19a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 19V9.5A1.5 1.5 0 0 1 9 8Z', 'translate(1px, 1px)')
	],
	ellipsis: [part(dot(5.5, 12), 'translateX(-2px)'), part(dot(12, 12), 'translateY(-1.2px)'), part(dot(18.5, 12), 'translateX(2px)')],
	folderUp: [
		part('M3 10V6a1.5 1.5 0 0 1 1.5-1.5H9l2.5 2.5H19a2 2 0 0 1 2 2v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V10h18', 'scaleY(.92)', 'bottom center'),
		part('M12 17.75V13.5m-2.5 2.5 2.5-2.5 2.5 2.5', 'translateY(-1px)')
	],
	footprints: [
		part('M18.5 10a6.5 6.5 0 0 0-13 0c0 4.15 4.4 8.6 6.5 10.5 2.1-1.9 6.5-6.35 6.5-10.5z', 'translateY(-2.5px)'),
		part('M14.25 9.75a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 1 1 4.5 0z', 'translateY(-2.5px) scale(1.18)')
	],
	friends: [
		part('M10.4 8H7a4 4 0 0 0 0 8h3.4', 'translateX(-1.5px)'),
		part('M13.6 8H17a4 4 0 0 1 0 8h-3.4', 'translateX(1.5px)'),
		part('M8.5 12h7', 'scaleX(1.3)')
	],
	globe: [
		part(circle),
		part('M3.5 12h17'),
		part('M12 3.5a4.25 8.5 0 0 0 0 17 4.25 8.5 0 0 0 0-17z', 'scaleX(.62)')
	],
	gripVertical: [
		part(dot(9, 6) + dot(9, 12) + dot(9, 18), 'translateX(-1.5px)'),
		part(dot(15, 6) + dot(15, 12) + dot(15, 18), 'translateX(1.5px)')
	],
	hammer: [
		part('m10.25 9.75-6.5 7a2.25 2.25 0 0 0 3.2 3.2l7-6.5', 'rotate(-19deg)', '40% 68%'),
		part('M9 8.5 12.5 5c1.8-1.8 4.6-1.8 6.3 0L21 7.2l-2.7 2.7-1.25-1.25-3.4 3.4z', 'rotate(-19deg)', '0% 100%')
	],
	heading1: heading('M16 11l1.75-1.25v8m-1.75 0h4'),
	heading2: heading('M15.5 11.5a2.25 2.25 0 0 1 4.5.25c0 1.45-1.9 2.65-4.5 6h4.5'),
	heading3: heading('M15.75 10.75a2.25 1.75 0 1 1 2.1 3.4 2.25 1.75 0 1 1-2.1 3.1'),
	heading4: heading('M19 17.75V10l-3.5 5.25h5'),
	heading5: heading('M20 10h-3.6l-.65 3.75c.6-.4 1.1-.6 1.8-.6a2.25 2.25 0 1 1-1.8 3.6'),
	heading6: heading('M19.8 10.6c-2.4-1.7-4.25.6-4.25 4.25 0 1.9.8 3 2.4 3a2.1 2.1 0 1 0-2-3'),
	image: [
		part(picture),
		part('m4 16 4.5-4.5 3.2 3.5 3.3-4 5 5m-4.25-8.25h.1', 'translateY(-1.8px)')
	],
	imageOff: [
		part('M7.5 4.5H19A1.5 1.5 0 0 1 20.5 6v10m-4 3.5H5A1.5 1.5 0 0 1 3.5 18V8.5m.5 8 4.5-4 4 4.25m3.25-9h.1'),
		part('M3.5 3.5l17 17', 'rotate(-8deg)')
	],
	indentDecrease: [
		part('M4.5 5.5h15m-15 13h15m-8.25-6.5h8.25'),
		part('m7.25 9.5-2.75 2.5 2.75 2.5', 'translateX(-2px)')
	],
	indentIncrease: [
		part('M4.5 5.5h15m-15 13h15m-8.25-6.5h8.25'),
		part('m4.5 9.5 2.75 2.5-2.75 2.5', 'translateX(1px)')
	],
	info: [part(circle), part('M12 8h.1m0 3.5v5', 'translateY(-.8px) scaleY(1.15)')],
	italic: [part('M12 4.5h6.5m-13 15h6.5m3.25-15-6.5 15', 'skewX(-12deg)')],
	languages: [
		part('M3 7h10.5M8.25 4.5V7m-3 2.5a13 13 0 0 0 6.5 7m.75-9.5c-1.1 4.5-4.1 7.8-9 10', 'translate(-1px, -.7px)'),
		part('m13 19.5 4-8 4 8m-6.6-2.8h5.2', 'translate(1px, .7px)')
	],
	layoutDashboard: [
		part('M4 4.5h6.6v6.25H4zm9.6 0h6.6v4.25h-6.6z', 'translateY(-1px)'),
		part('M4 13.75h6.6v5.75H4zm9.6-2h6.6v7.75h-6.6z', 'translateY(1px)')
	],
	layoutGrid: [
		part('M4.5 4.5h5.75v5.75H4.5z', 'translate(-1px, -1px)'), part('M13.75 4.5h5.75v5.75h-5.75z', 'translate(1px, -1px)'),
		part('M4.5 13.75h5.75v5.75H4.5z', 'translate(-1px, 1px)'), part('M13.75 13.75h5.75v5.75h-5.75z', 'translate(1px, 1px)')
	],
	link2: [
		part('M9.5 8.25H7.25a3.75 3.75 0 1 0 0 7.5H9.5', 'translateX(-1.5px)'),
		part('M14.5 8.25h2.25a3.75 3.75 0 1 1 0 7.5H14.5', 'translateX(1.5px)'),
		part('M8.5 12h7', 'scaleX(1.35)')
	],
	list: [part(listLines, 'scaleX(1.13)', 'left center'), part('M4.5 6h.1m-.1 6h.1m-.1 6h.1', 'translateX(-1px)')],
	listChecks: [part('M11 8h8.5M11 16h8.5'), part('m3.75 8 1.45 1.45L7.75 6.5m-4 9.5 1.45 1.45 2.55-2.95', 'translateY(-1px) scale(1.12)')],
	listOrdered: [part('M10.5 8h9m-9 8h9', 'scaleX(1.12)', 'left center'), part('M4.5 6.5 6 5.25V10m-1.5 0h3M4 15.5a1.75 1.75 0 0 1 3.5 0c0 1-1.25 1.8-3.5 4h3.75', 'translateX(-1px)')],
	listTree: [part('M5 4.5v11a2 2 0 0 0 2 2h3m-5-8h5'), part('M10 8.5h9m-5.5 9h5.5', 'scaleX(1.14)', 'left center')],
	menu: [part('M4.5 6h15', 'translateY(1.5px)'), part('M4.5 12h15', 'scaleX(.78)', 'left center'), part('M4.5 18h15', 'translateY(-1.5px)')],
	minus: [part('M5.5 12h13', 'scaleX(1.25)')],
	monitor: [
		part('M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9A1.5 1.5 0 0 1 19 16.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z', 'scaleY(.9)', 'bottom center'),
		part('M12 16.5V20m-4.5 0h9', 'scaleX(1.18)')
	],
	moon: [part('M20.25 15.2A8.5 8.5 0 0 1 9 4.1 8.5 8.5 0 1 0 20.25 15.2z', 'rotate(-19deg)')],
	palette: [
		part('M20.5 11a8.5 7.5 0 1 0-8.5 8.5h1.5a1.75 1.75 0 0 0 1.2-3.05c-.8-.7-.28-2.1.8-2.1H17a3.5 3.5 0 0 0 3.5-3.35z', 'rotate(-12deg)'),
		part('M7.75 10.75h.1m2.7-3.45h.1m4.15.15h.1m2.25 3.05h.1', 'translate(.4px, -.8px)')
	],
	panelLeftClose: [part(panel), part('M9 9v10m6.5-7.5-2.75 2.25L15.5 16', 'translateX(-2px)')],
	panelLeftDashed: [part(panel), part('M8.75 10.5v1.25m0 2.75v1.25m0 2.75v.35m5-5.1h4', 'translateX(-2px)')],
	panelLeftOpen: [part(panel), part('M8 11.5l2.75 2.25L8 16m5.25-2.25h3.5', 'translateX(1.1px)')],
	panelsTopLeft: [part(panel), part('M8 8.5v11m3.8-6h5.4', 'translateX(2px)')],
	plus: [part('M12 5.5v13m-6.5-6.5h13', 'rotate(12deg) scale(1.1)')],
	posts: [part(page), part('M9 10.5h6', 'scaleX(.72)', 'left center'), part('M9 14h5.3', 'scaleX(1.14)', 'left center'), part('M9 17.5h4.5', 'scaleX(.62)', 'left center')],
	quote: [
		part('M5 12h4v4.5H4.5v-3.25c0-3 1.6-5 4.25-5.75', 'translateY(-2px)'),
		part('M15.5 12h4v4.5H15v-3.25c0-3 1.6-5 4.25-5.75', 'translateY(-2px)')
	],
	redo2: [part('M19 8.75h-8.75a5.75 5.75 0 0 0 0 11.5h2.5M15.5 5.25 19 8.75l-3.5 3.5', 'translateX(2px)')],
	refreshCw: [part('M19.5 10a7.75 7.75 0 0 0-13-3.75L4.25 8.5m0-4.25V8.5H8.5M4.5 14a7.75 7.75 0 0 0 13 3.75l2.25-2.25m0 4.25V15.5H15.5', 'rotate(90deg)')],
	rocket: [
		part('M9 15.5c.5-5.7 4.7-10.5 10.75-11.25-.75 6-5.55 10.25-11.25 10.75m.8-6.5c-2.85.15-4.4 1.5-5.3 4.3l4.35-.6m7.15 2.5c-.15 2.85-1.5 4.4-4.3 5.3l.6-4.35m2.85-5.4h.1', 'translate(1.6px, -1.6px)'),
		part('M6.75 17.25c-1.8 0-3.25 1.45-3.25 3.25 1.8 0 3.25-1.45 3.25-3.25z', 'scale(1.16)', 'top right')
	],
	scrollText: [
		part('M7 5h10.5A2.5 2.5 0 0 1 20 7.5v1h-3.5v8A3.5 3.5 0 0 1 13 20H6a2.5 2.5 0 0 1-2.5-2.5v-1h8v1A2.5 2.5 0 0 0 14 20M7 5a2.5 2.5 0 0 0-2.5 2.5v2H7V5z', 'scaleY(1.12)', 'top center'),
		part('M9.75 9.75h3.5m-3.5 3.75h3.5', 'scaleX(1.16)', 'left center')
	],
	search: [part('M15.75 10.25a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0z', 'translate(-.8px, -.8px) scale(1.16)'), part('m14.25 14.25 5.5 5.5', 'scale(1.16)', 'bottom right')],
	settings: [
		part('m9.75 3.5-.5 2.1-1.55.9-2.05-.65-2.25 3.9 1.55 1.45v1.8L3.4 14.45l2.25 3.9 2.05-.65 1.55.9.5 2.1h4.5l.5-2.1 1.55-.9 2.05.65 2.25-3.9-1.55-1.45v-1.8l1.55-1.45-2.25-3.9-2.05.65-1.55-.9-.5-2.1z', 'rotate(60deg)'),
		part('M14.75 12a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0z', 'scale(1.16)')
	],
	strikethrough: [
		part('M16.25 7a4.75 3 0 0 0-8.5 1c0 1.3 1.2 2.05 3.2 2.6m2.1 2.8c2 .55 3.2 1.3 3.2 2.6a4.75 3 0 0 1-8.5 1'),
		part('M4.5 12h15', 'scaleX(1.2)')
	],
	sun: [part('M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z', 'scale(1.1)'), part('M12 3.5v2m0 13v2m8.5-8.5h-2m-13 0h-2m14.5-6-1.4 1.4M7.4 16.6 6 18m12 0-1.4-1.4M7.4 7.4 6 6', 'rotate(22.5deg)')],
	table2: [part('M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z'), part('M3.5 9.25h17m-17 5.25h17M12 9.25V19.5', 'scaleY(.86)', 'bottom center')],
	trash2: [part('M6.5 10.25v8.25A1.5 1.5 0 0 0 8 20h8a1.5 1.5 0 0 0 1.5-1.5v-8.25M10 12v4.5m4-4.5v4.5'), part('M4.5 7.5h15m-10-2V4H14.5v1.5', 'translateY(-1.4px) rotate(-11deg)', 'right bottom')],
	undo2: [part('M5 8.75h8.75a5.75 5.75 0 0 1 0 11.5h-2.5M8.5 5.25 5 8.75l3.5 3.5', 'translateX(-2px)')],
	upload: [part('M4.5 14.5v3.75A1.75 1.75 0 0 0 6.25 20h11.5a1.75 1.75 0 0 0 1.75-1.75V14.5'), part('M12 15V4.5M7.75 8.75 12 4.5l4.25 4.25', 'translateY(-2.25px)')],
	userPlus: [
		part('M12.5 7.5a3 3 0 1 1-6 0 3 3 0 1 1 6 0zm-9 12v-1.25a6 4.5 0 0 1 12 0v1.25'),
		part('M17.5 7.5v6m-3-3h6', 'translateX(.7px) rotate(12deg) scale(1.12)')
	],
	userRound: [part(head, 'translateY(-1.5px)'), part(shoulders, 'scaleX(1.12)', 'center bottom')],
	usersRound: [
		part('M13.75 6.75a3 3 0 1 1-6 0 3 3 0 1 1 6 0zM4.25 20v-2A6.5 4.75 0 0 1 17.25 18v2', 'translateX(-1px)'),
		part('M16.5 4.5a3 3 0 0 1 0 5.75m2 3.25a5 4.5 0 0 1 2.75 4.25V20', 'translateX(.6px)')
	],
	x: [part('m6 6 12 12', 'rotate(12deg)'), part('M18 6 6 18', 'rotate(-12deg)')]
} satisfies Record<string, readonly IconLayer[]>;

export type IconName = keyof typeof iconDefinitions;
