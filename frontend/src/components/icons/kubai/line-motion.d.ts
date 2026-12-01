// Types for line-motion.js (the Kubai Line motion engine).
export type LineEffect = {
	t: string;
	on?: string | readonly (string | readonly string[])[];
	o?: number[];
	oBadge?: boolean;
	by?: boolean;
	stagger?: number;
	ms?: number;
	loop?: boolean;
	fill?: Partial<LineEffect>;
	[key: string]: unknown;
};

export type LineAnimation = {
	/** Plays the effect once; a motion already under way keeps going. */
	play(): void;
	/** Returns every part to rest at once. */
	stop(): void;
	/** Hovering keeps a looping effect running; it ends its cycle once left. */
	hover(on: boolean): void;
	/** Paints the pose at t ms (for checks and video frames). */
	at(t: number): void;
	readonly length: number;
	readonly loops: boolean;
};

export function attach(svg: SVGSVGElement, fx: LineEffect | readonly LineEffect[] | null | undefined): LineAnimation;
export function impulse(t: number, hz?: number, z?: number): number;
export function settle(t: number, hz?: number, z?: number): number;
export function scalePath(d: string, kx?: number, ky?: number, ox?: number, oy?: number): string;
export function transform(p: Record<string, unknown>): string;
export const EFFECTS: Record<string, { loop?: boolean; len(spec: LineEffect, groups: number): number; pose(spec: LineEffect, t: number, index: number, groups: number): object }>;
