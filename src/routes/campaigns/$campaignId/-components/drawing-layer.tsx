import { useQuery } from "@tanstack/react-query";
import type { Id } from "convex/_generated/dataModel";
import { useEffect, useMemo, useState } from "react";
import { Layer, type LayerProps, Source, useMap } from "react-map-gl/maplibre";

import { colors, type PinColor } from "@/colors";
import { simplifyStroke, type StrokePoint } from "@/lib/simplify-stroke";
import {
	drawingQueries,
	isSavedDrawingId,
	useAddDrawingMutation,
	useRemoveDrawingMutation,
} from "@/queries/drawings";
import { useAppStore } from "@/store/app-store";

import type { PenWidth } from "../../../../../shared/drawings";
import { normalizePinColor } from "../../../../../shared/pins";
import { type Pixel, trackMapGesture } from "./track-map-gesture";

// Movement below this still counts as a tap, which places a point.
const TAP_TOLERANCE_PX = 6;
const SAMPLE_DISTANCE_PX = 3;
// Thin strokes would be hard to hit with a finger otherwise.
const ERASER_REACH_PX = 8;

// Lets street names and buildings show through.
const DRAWING_OPACITY = 0.5;

const lineLayer = {
	id: "drawings-line",
	type: "line",
	filter: ["==", ["geometry-type"], "LineString"],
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

const draftLineLayer = { ...lineLayer, id: "drawing-draft-line" };
const draftPointLayer = { ...pointLayer, id: "drawing-draft-point" };

function distance(a: Pixel, b: Pixel) {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

type Stroke = { points: StrokePoint[]; color: PinColor; width: PenWidth };

function toFeature(
	{
		points,
		color,
		width,
	}: { points: StrokePoint[]; color: string; width: number },
	id?: string,
): GeoJSON.Feature {
	const coordinates = points.map((p) => [p.longitude, p.latitude]);
	return {
		type: "Feature",
		geometry:
			coordinates.length === 1
				? { type: "Point", coordinates: coordinates[0] }
				: { type: "LineString", coordinates },
		properties: { id, color: colors[normalizePinColor(color)].rgb, width },
	};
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
	const [draft, setDraft] = useState<Stroke | null>(null);
	// The finished stroke that is still being saved.
	const [saving, setSaving] = useState<Stroke | null>(null);

	useEffect(() => {
		if (!map || tool !== "pen") return;
		let last: Pixel = { x: 0, y: 0 };
		let stroke: Stroke | null = null;

		function toPoint({ x, y }: Pixel): StrokePoint {
			const { lat, lng } = map!.unproject([x, y]);
			return { latitude: lat, longitude: lng };
		}

		return trackMapGesture(map, {
			onStart: (pixel) => {
				const { pinColor, penWidth, pinFilter } = useAppStore.getState();
				// The stroke would be hidden as soon as it is saved.
				if (!pinFilter.colors[pinColor]) return false;
				last = pixel;
				stroke = { points: [toPoint(pixel)], color: pinColor, width: penWidth };
				setDraft(stroke);
				return true;
			},
			onMove: (pixel) => {
				if (!stroke) return;
				const threshold =
					stroke.points.length === 1 ? TAP_TOLERANCE_PX : SAMPLE_DISTANCE_PX;
				if (distance(last, pixel) < threshold) return;
				last = pixel;
				stroke = { ...stroke, points: [...stroke.points, toPoint(pixel)] };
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
				setSaving(finished);
				// The draft stays until the save settles, so the stroke does not blink
				// before the optimistic update has reached the map.
				addDrawing(
					{
						...finished,
						campaignId,
						points: simplifyStroke(finished.points, map.getZoom()),
					},
					{
						onSettled: () =>
							setDraft((current) => (current === finished ? null : current)),
					},
				);
			},
			onCancel: () => {
				stroke = null;
				setDraft(null);
			},
		});
	}, [map, tool, campaignId, addDrawing]);

	useEffect(() => {
		if (!map || tool !== "eraser") return;
		let last: Pixel = { x: 0, y: 0 };
		let dragging = false;
		// Erased drawings stay on the map for a few frames, so remember them.
		let erased = new Set<string>();

		function findDrawings({ x, y }: Pixel) {
			return map!
				.queryRenderedFeatures(
					[
						[x - ERASER_REACH_PX, y - ERASER_REACH_PX],
						[x + ERASER_REACH_PX, y + ERASER_REACH_PX],
					],
					{ layers: [lineLayer.id, pointLayer.id] },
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
						findDrawings({
							x: last.x + ((pixel.x - last.x) * step) / steps,
							y: last.y + ((pixel.y - last.y) * step) / steps,
						}),
					);
				last = pixel;
			},
			onEnd: (ignoreTap) => {
				// A tap only takes the topmost drawing.
				if (!dragging && !ignoreTap) erase(findDrawings(last).slice(0, 1));
			},
			onCancel: () => {},
		});
	}, [map, tool, removeDrawing]);

	const saved = useMemo(
		() =>
			toCollection(
				(drawings ?? [])
					.filter((d) => visibleColors[normalizePinColor(d.color)])
					.map((d) => toFeature(d, d._id)),
			),
		[drawings, visibleColors],
	);
	// Both are translucent, so showing the draft on top of its saved copy would
	// darken the stroke. Simplifying keeps the first point, which identifies it.
	const isDraftSaved =
		draft !== null &&
		draft === saving &&
		(drawings ?? []).some(
			({ points: [first] }) =>
				first.longitude === draft.points[0].longitude &&
				first.latitude === draft.points[0].latitude,
		);
	const drafted = useMemo(
		() => toCollection(draft && !isDraftSaved ? [toFeature(draft)] : []),
		[draft, isDraftSaved],
	);

	// Rendered even while empty: layers stack in mounting order, and the drawings
	// belong below the pins.
	return (
		<>
			<Source id="drawings-source" type="geojson" data={saved}>
				<Layer {...lineLayer} />
				<Layer {...pointLayer} />
			</Source>
			<Source id="drawing-draft-source" type="geojson" data={drafted}>
				<Layer {...draftLineLayer} />
				<Layer {...draftPointLayer} />
			</Source>
		</>
	);
}
