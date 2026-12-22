import { lineString, simplify } from "@turf/turf";

import { MAX_DRAWING_POINTS } from "../../shared/drawings";

export type StrokePoint = { latitude: number; longitude: number };

const TOLERANCE_PX = 0.5;
const TILE_SIZE_PX = 512;

// Drops points that make no visible difference at the zoom the stroke was drawn
// at, since every viewer of the campaign has to download them.
export function simplifyStroke(
	points: StrokePoint[],
	zoom: number,
): StrokePoint[] {
	if (points.length < 3) return points;
	const stride = Math.ceil(points.length / (MAX_DRAWING_POINTS - 1));
	const sampled = points.filter(
		(_, i) => i % stride === 0 || i === points.length - 1,
	);
	const line = lineString(sampled.map((p) => [p.longitude, p.latitude]));
	const tolerance = (TOLERANCE_PX * 360) / (TILE_SIZE_PX * 2 ** zoom);
	return simplify(line, { tolerance }).geometry.coordinates.map(
		([longitude, latitude]) => ({ longitude, latitude }),
	);
}
