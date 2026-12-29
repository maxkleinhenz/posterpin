import { useQuery } from "@tanstack/react-query";
import { circle, distance as distanceOnEarth, unkinkPolygon } from "@turf/turf";
import type { Id } from "convex/_generated/dataModel";
import type { InsertDrawing } from "convex/schema";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	Layer,
	type LayerProps,
	type MapRef,
	Source,
	useMap,
} from "react-map-gl/maplibre";

import { colors, type PinColor } from "@/colors";
import { simplifyStroke, type StrokePoint } from "@/lib/simplify-stroke";
import {
	drawingQueries,
	isSavedDrawingId,
	useAddDrawingMutation,
	useRemoveDrawingMutation,
} from "@/queries/drawings";
import { useAppStore } from "@/store/app-store";

import {
	MAX_CIRCLE_RADIUS_M,
	MIN_POLYGON_CORNERS,
} from "../../../../../shared/drawings";
import { normalizePinColor } from "../../../../../shared/pins";
import { type Pixel, trackMapGesture } from "./track-map-gesture";

// Movement below this still counts as a tap, which places a point.
const TAP_TOLERANCE_PX = 6;
const SAMPLE_DISTANCE_PX = 3;
// Thin strokes would be hard to hit with a finger otherwise.
const ERASER_REACH_PX = 8;
// How close to its first corner a tap closes a polygon.
const CLOSE_REACH_PX = 16;
const CIRCLE_STEPS = 128;

// Lets street names and buildings show through.
const DRAWING_OPACITY = 0.5;
const FILL_OPACITY = 0.2;

const fillLayer = {
	id: "drawings-fill",
	type: "fill",
	filter: ["==", ["get", "part"], "area"],
	paint: { "fill-color": ["get", "color"], "fill-opacity": FILL_OPACITY },
} as const satisfies LayerProps;

const lineLayer = {
	id: "drawings-line",
	type: "line",
	// Includes the outlines of circles and polygons.
	filter: [
		"all",
		["==", ["get", "part"], "stroke"],
		["!=", ["geometry-type"], "Point"],
	],
	layout: { "line-cap": "round", "line-join": "round" },
	paint: {
		"line-color": ["get", "color"],
		"line-width": ["get", "width"],
		"line-opacity": DRAWING_OPACITY,
	},
} as const satisfies LayerProps;

// The radius equals the stroke width, so a point is twice as wide as a line of
// the same pen and does not get lost on the map.
const pointLayer = {
	id: "drawings-point",
	type: "circle",
	filter: ["==", ["geometry-type"], "Point"],
	paint: {
		"circle-color": ["get", "color"],
		"circle-opacity": DRAWING_OPACITY,
		"circle-radius": ["get", "width"],
	},
} as const satisfies LayerProps;

// Dragging the eraser only takes what it touches here. Otherwise strokes inside
// of a polygon could not be erased without losing the polygon.
const strokeLayerIds: string[] = [lineLayer.id, pointLayer.id];

const draftFillLayer = { ...fillLayer, id: "drawing-draft-fill" };
const draftLineLayer = { ...lineLayer, id: "drawing-draft-line" };
const draftPointLayer = { ...pointLayer, id: "drawing-draft-point" };

function distance(a: Pixel, b: Pixel) {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

function toPoint(map: Pick<MapRef, "unproject">, { x, y }: Pixel): StrokePoint {
	const { lat, lng } = map.unproject([x, y]);
	return { latitude: lat, longitude: lng };
}

// What is being drawn, in the color and width that are currently selected. A
// circle has no radius until the pointer has left its center.
type Sketch = Pick<InsertDrawing, "shape" | "points" | "radius">;
type Drawing = Omit<InsertDrawing, "campaignId">;

// A drawing in a hidden color would vanish as soon as it is saved.
function isSelectedColorHidden() {
	const { pinColor, pinFilter } = useAppStore.getState();
	return !pinFilter.colors[pinColor];
}

function toPosition({ longitude, latitude }: StrokePoint): [number, number] {
	return [longitude, latitude];
}

function toGeometry({ shape, points, radius }: Sketch): GeoJSON.Geometry {
	const coordinates = points.map(toPosition);
	if (shape === "circle" && radius !== undefined)
		return circle(coordinates[0], radius, {
			steps: CIRCLE_STEPS,
			units: "meters",
		}).geometry;
	if (shape === "polygon")
		return { type: "Polygon", coordinates: [[...coordinates, coordinates[0]]] };
	return coordinates.length === 1
		? { type: "Point", coordinates: coordinates[0] }
		: { type: "LineString", coordinates };
}

// MapLibre fills areas outside of an outline that crosses itself, so split it.
function toAreas(outline: GeoJSON.Polygon): GeoJSON.Polygon[] {
	try {
		return unkinkPolygon(outline).features.map((part) => part.geometry);
	} catch {
		// Turf refuses outlines with two corners in the very same place.
		return [outline];
	}
}

// Shapes consist of their outline and separate areas to fill.
function toFeatures(drawing: Drawing, id?: string): GeoJSON.Feature[] {
	const color = colors[normalizePinColor(drawing.color)].rgb;
	const toPart = (
		part: "stroke" | "area",
		geometry: GeoJSON.Geometry,
	): GeoJSON.Feature => ({
		type: "Feature",
		geometry,
		properties: { id, part, color, width: drawing.width },
	});
	const outline = toGeometry(drawing);
	const stroke = toPart("stroke", outline);
	if (outline.type !== "Polygon") return [stroke];
	const areas = drawing.shape === "polygon" ? toAreas(outline) : [outline];
	return [...areas.map((area) => toPart("area", area)), stroke];
}

// An unfinished polygon is an open line with a dot on the corner that closes it.
function toOpenPolygon(drawing: Drawing): GeoJSON.Feature[] {
	const line = { ...drawing, shape: undefined };
	const start = toFeatures({ ...line, points: line.points.slice(0, 1) });
	return line.points.length === 1 ? start : [...toFeatures(line), ...start];
}

function toCollection(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features };
}

export default function DrawingLayer({
	campaignId,
}: {
	campaignId: Id<"campaigns">;
}) {
	const { current: map } = useMap();
	const { data: drawings } = useQuery(drawingQueries.list(campaignId));
	const { mutate: addDrawing } = useAddDrawingMutation();
	const { mutate: removeDrawing } = useRemoveDrawingMutation();
	const tool = useAppStore((state) =>
		state.mode.mode === "drawing" ? state.mode.tool : null,
	);
	const visibleColors = useAppStore((state) => state.pinFilter.colors);
	const pinColor = useAppStore((state) => state.pinColor);
	const penWidth = useAppStore((state) => state.penWidth);
	const [draft, setDraft] = useState<Sketch | null>(null);
	// The finished drawing that is still being saved.
	const [saving, setSaving] = useState<(Drawing & { color: PinColor }) | null>(
		null,
	);

	const save = useCallback(
		(sketch: Sketch) => {
			const { pinColor, penWidth } = useAppStore.getState();
			const finished = { ...sketch, color: pinColor, width: penWidth };
			setDraft(null);
			// Shown until the save settles, so the drawing does not blink before the
			// optimistic update has reached the map.
			setSaving(finished);
			addDrawing(
				{ ...finished, campaignId },
				{
					onSettled: () =>
						setSaving((current) => (current === finished ? null : current)),
				},
			);
		},
		[addDrawing, campaignId],
	);

	useEffect(() => {
		if (!map || tool !== "pen") return;
		let last: Pixel = { x: 0, y: 0 };
		let stroke: Sketch | null = null;

		return trackMapGesture(map, {
			onStart: (pixel) => {
				if (isSelectedColorHidden()) return false;
				last = pixel;
				stroke = { points: [toPoint(map, pixel)] };
				setDraft(stroke);
				return true;
			},
			onMove: (pixel) => {
				if (!stroke) return;
				const threshold =
					stroke.points.length === 1 ? TAP_TOLERANCE_PX : SAMPLE_DISTANCE_PX;
				if (distance(last, pixel) < threshold) return;
				last = pixel;
				stroke = { ...stroke, points: [...stroke.points, toPoint(map, pixel)] };
				setDraft(stroke);
			},
			onEnd: (ignoreTap) => {
				if (!stroke) return;
				const finished = stroke;
				stroke = null;
				// Pressing or releasing Space around a pan must not leave a point.
				if (ignoreTap && finished.points.length === 1) {
					setDraft(null);
					return;
				}
				save({ points: simplifyStroke(finished.points, map.getZoom()) });
			},
			onCancel: () => {
				stroke = null;
				setDraft(null);
			},
		});
	}, [map, tool, save]);

	useEffect(() => {
		if (!map || tool !== "circle") return;
		let start: Pixel = { x: 0, y: 0 };
		let drawing: Sketch | null = null;

		return trackMapGesture(map, {
			onStart: (pixel) => {
				if (isSelectedColorHidden()) return false;
				start = pixel;
				drawing = { shape: "circle", points: [toPoint(map, pixel)] };
				setDraft(drawing);
				return true;
			},
			onMove: (pixel) => {
				if (!drawing) return;
				const radius =
					distance(start, pixel) < TAP_TOLERANCE_PX
						? undefined
						: Math.min(
								MAX_CIRCLE_RADIUS_M,
								distanceOnEarth(
									toPosition(drawing.points[0]),
									toPosition(toPoint(map, pixel)),
									{ units: "meters" },
								),
							);
				drawing = { ...drawing, radius };
				setDraft(drawing);
			},
			onEnd: () => {
				if (drawing?.radius) save(drawing);
				else setDraft(null);
				drawing = null;
			},
			onCancel: () => {
				drawing = null;
				setDraft(null);
			},
		});
	}, [map, tool, save]);

	useEffect(() => {
		if (!map || tool !== "polygon") return;
		let corners: StrokePoint[] = [];
		// The corners before the current gesture, in case it gets canceled.
		let before: StrokePoint[] = [];
		// Where the current gesture would place a corner.
		let last: Pixel = { x: 0, y: 0 };
		let dragging = false;

		function show() {
			const points = dragging ? [...corners, toPoint(map!, last)] : corners;
			setDraft(points.length > 0 ? { shape: "polygon", points } : null);
		}

		function isNear(corner: StrokePoint, reach: number) {
			return distance(last, map!.project(toPosition(corner))) < reach;
		}

		function revert() {
			corners = before;
			dragging = false;
			show();
		}

		const stopTracking = trackMapGesture(map, {
			onStart: (pixel) => {
				if (isSelectedColorHidden()) return false;
				before = corners;
				last = pixel;
				dragging = false;
				// Dragging from the very first corner pulls out the first edge.
				if (corners.length === 0) corners = [toPoint(map, pixel)];
				show();
				return true;
			},
			onMove: (pixel) => {
				if (!dragging && distance(last, pixel) < TAP_TOLERANCE_PX) return;
				dragging = true;
				last = pixel;
				show();
			},
			onEnd: (ignoreTap) => {
				if (ignoreTap && !dragging) {
					revert();
					return;
				}
				dragging = false;
				const isOnLast = isNear(corners[corners.length - 1], TAP_TOLERANCE_PX);
				// A double tap on the last corner closes the polygon as well.
				if (
					corners.length >= MIN_POLYGON_CORNERS &&
					(isOnLast || isNear(corners[0], CLOSE_REACH_PX))
				) {
					save({ shape: "polygon", points: corners });
					corners = [];
					return;
				}
				if (!isOnLast) corners = [...corners, toPoint(map, last)];
				show();
			},
			onCancel: revert,
		});
		return () => {
			stopTracking();
			setDraft(null);
		};
	}, [map, tool, save]);

	useEffect(() => {
		if (!map || tool !== "eraser") return;
		let last: Pixel = { x: 0, y: 0 };
		let dragging = false;
		// Erased drawings stay on the map for a few frames, so remember them.
		let erased = new Set<string>();

		function findDrawings({ x, y }: Pixel, layers: string[]) {
			return map!
				.queryRenderedFeatures(
					[
						[x - ERASER_REACH_PX, y - ERASER_REACH_PX],
						[x + ERASER_REACH_PX, y + ERASER_REACH_PX],
					],
					{ layers },
				)
				.map((feature) => feature.properties.id as string);
		}

		function erase(ids: string[]) {
			for (const id of ids) {
				if (erased.has(id) || !isSavedDrawingId(id)) continue;
				erased.add(id);
				removeDrawing({ id });
			}
		}

		return trackMapGesture(map, {
			// Nothing is erased yet, as a second finger may follow to move the map.
			onStart: (pixel) => {
				last = pixel;
				dragging = false;
				erased = new Set();
				return true;
			},
			onMove: (pixel) => {
				const length = distance(last, pixel);
				if (!dragging && length < TAP_TOLERANCE_PX) return;
				dragging = true;
				// A fast pointer skips pixels, so check the way in between as well.
				const steps = Math.max(1, Math.ceil(length / ERASER_REACH_PX));
				for (let step = 0; step <= steps; step++)
					erase(
						findDrawings(
							{
								x: last.x + ((pixel.x - last.x) * step) / steps,
								y: last.y + ((pixel.y - last.y) * step) / steps,
							},
							strokeLayerIds,
						),
					);
				last = pixel;
			},
			onEnd: (ignoreTap) => {
				// A tap only takes the topmost drawing. Fills are below all strokes.
				if (!dragging && !ignoreTap)
					erase(
						findDrawings(last, [...strokeLayerIds, fillLayer.id]).slice(0, 1),
					);
			},
			onCancel: () => {},
		});
	}, [map, tool, removeDrawing]);

	const saved = useMemo(
		() =>
			toCollection(
				(drawings ?? [])
					.filter((d) => visibleColors[normalizePinColor(d.color)])
					.flatMap((d) => toFeatures(d, d._id)),
			),
		[drawings, visibleColors],
	);
	// Both are translucent, so showing the finished drawing on top of its saved
	// copy would darken it. Its first point identifies it.
	const isSaved =
		saving !== null &&
		(drawings ?? []).some(
			({ points: [first] }) =>
				first.longitude === saving.points[0].longitude &&
				first.latitude === saving.points[0].latitude,
		);
	const drafted = useMemo(() => {
		if (draft) {
			if (!visibleColors[pinColor]) return toCollection([]);
			const drawing = { ...draft, color: pinColor, width: penWidth };
			return toCollection(
				draft.shape === "polygon"
					? toOpenPolygon(drawing)
					: toFeatures(drawing),
			);
		}
		const isShown = saving && !isSaved && visibleColors[saving.color];
		return toCollection(isShown ? toFeatures(saving) : []);
	}, [draft, pinColor, penWidth, saving, isSaved, visibleColors]);

	// Rendered even while empty: layers stack in mounting order, and the drawings
	// belong below the pins.
	return (
		<>
			<Source id="drawings-source" type="geojson" data={saved}>
				<Layer {...fillLayer} />
				<Layer {...lineLayer} />
				<Layer {...pointLayer} />
			</Source>
			<Source id="drawing-draft-source" type="geojson" data={drafted}>
				<Layer {...draftFillLayer} />
				<Layer {...draftLineLayer} />
				<Layer {...draftPointLayer} />
			</Source>
		</>
	);
}
