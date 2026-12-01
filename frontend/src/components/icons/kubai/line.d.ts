// Types for line.js (plain JavaScript port of the Kubai Line renderer).
import type { LineEffect } from './line-motion.js';

export type LineLayer = {
	d: string;
	k: string;
	key: string;
	part?: string;
	on?: string;
	lit?: boolean;
	tint?: boolean;
	ghost?: boolean;
	sc?: number;
	cap?: string;
	tf?: string;
	vc?: number;
	cut?: { d: string; w: number };
	cutD?: string;
	gap?: boolean;
	occ?: boolean;
	clip?: unknown[];
};

export type LineSnapshot = { o?: LineLayer[]; f?: LineLayer[]; x?: LineLayer[]; a?: LineLayer[] };

export type LineDefinition = {
	name?: string;
	fx?: LineEffect | LineEffect[];
	w: Record<string, LineSnapshot>;
};

export const LINE_VIEWBOX: string;
export const LINE_STROKE: { min: number; max: number; step: number; regular: number };
export function lineMarkup(def: LineDefinition, options?: { s?: number; variant?: string }): string;
