// Stroke widths the pen offers, in screen pixels.
export const penWidths = [
	{ value: 5, label: "Dünn" },
	{ value: 10, label: "Mittel" },
	{ value: 16, label: "Dick" },
] as const;

export type PenWidth = (typeof penWidths)[number]["value"];

export function isPenWidth(value: number): value is PenWidth {
	return penWidths.some((width) => width.value === value);
}

// Keeps a single drawing far below Convex's document and array size limits.
export const MAX_DRAWING_POINTS = 2000;

export const MIN_POLYGON_CORNERS = 3;
export const MAX_CIRCLE_RADIUS_M = 1_000_000;
