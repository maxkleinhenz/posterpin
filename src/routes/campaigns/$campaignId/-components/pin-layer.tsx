import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { Id } from "convex/_generated/dataModel";
import type { ExpressionSpecification } from "maplibre-gl";
import { useMemo } from "react";
import {
	type GeoJSONSourceSpecification,
	Layer,
	type LayerProps,
	Source,
} from "react-map-gl/maplibre";
import { useShallow } from "zustand/react/shallow";

import { colors, type PinColor } from "@/colors";

import "maplibre-gl/dist/maplibre-gl.css";
import { pinQueries } from "@/queries/pins";
import { useAppStore } from "@/store/app-store";

import { getPinStatus, normalizePinColor } from "../../../../../shared/pins";

export const hungSourceId = "pins-source-hung";
export const tookDownSourceId = "pins-source-took-down";
export const plannedSourceId = "pins-source-planned";

const pinColors = Object.keys(colors) as PinColor[];

function getPinColorKey(color: string | undefined): PinColor {
	if (color && Object.hasOwn(colors, color)) {
		return color as PinColor;
	}

	return "yellow";
}

function createDominantColorExpression(
	getValue: (color: PinColor) => string,
	fallback: string,
): ExpressionSpecification {
	const expression: unknown[] = ["case"];

	for (const color of pinColors) {
		expression.push(
			[
				"all",
				...pinColors
					.filter((candidate) => candidate !== color)
					.map((candidate) => [
						">=",
						["get", `colorCount_${color}`],
						["get", `colorCount_${candidate}`],
					]),
			],
			getValue(color),
		);
	}

	expression.push(fallback);

	return expression as ExpressionSpecification;
}

const clusterColorProperties = Object.fromEntries(
	pinColors.map((color) => [
		`colorCount_${color}`,
		["+", ["case", ["==", ["get", "colorKey"], color], 1, 0]],
	]),
);

export const hungClusterLayer = {
	id: "pins-cluster-hung",
	type: "circle",
	filter: ["has", "point_count"],
	paint: {
		"circle-radius": ["step", ["get", "point_count"], 25, 100, 35, 750, 45],
		"circle-color": createDominantColorExpression(
			(color) => colors[color].rgb,
			colors.yellow.rgb,
		),
		"circle-stroke-width": 2,
		"circle-stroke-color": "#ffffff",
	},
} as const satisfies LayerProps;

const hungClusterCountLayer = {
	id: "pins-cluster-count-hung",
	type: "symbol",
	filter: ["has", "point_count"],
	layout: {
		"text-field": "{point_count_abbreviated}",
		"text-font": ["DIN Offc Pro Medium", "Arial Unicode MS Bold"],
		"text-size": 16,
	},
	paint: {
		"text-color": createDominantColorExpression(
			(color) =>
				colors[getPinColorKey(color)].text === "text-black"
					? "#000000"
					: "#ffffff",
			"#000000",
		),
	},
} as const satisfies LayerProps;

export const pinsUnclusteredPointLayer = {
	id: "pins-layer-unclustered",
	type: "circle",
	filter: ["!", ["has", "point_count"]],
	paint: {
		"circle-radius": 18,
		"circle-color": ["coalesce", ["get", "colorRgb"], colors.yellow.rgb],
		"circle-stroke-width": 2,
		"circle-stroke-color": "#ffffff",
	},
} as const satisfies LayerProps;

export const tookDownClusterLayer = {
	id: "pins-cluster-took-down",
	type: "circle",
	filter: ["has", "point_count"],
	paint: {
		"circle-radius": ["step", ["get", "point_count"], 20, 100, 30, 750, 40],
		"circle-color": createDominantColorExpression(
			(color) => colors[color].rgb,
			colors.yellow.rgb,
		),
		// Clusters stay a little more solid than single pins so the count reads.
		"circle-opacity": 0.55,
		"circle-stroke-width": 2,
		"circle-stroke-color": "#ffffff",
		"circle-stroke-opacity": 0.7,
	},
} as const satisfies LayerProps;

const tookDownClusterCountLayer = {
	id: "pins-cluster-count-took-down",
	type: "symbol",
	filter: ["has", "point_count"],
	layout: {
		"text-field": "{point_count_abbreviated}",
		"text-font": ["DIN Offc Pro Medium", "Arial Unicode MS Bold"],
		"text-size": 16,
	},
	// The faded fill takes on the basemap underneath, so the halo carries contrast.
	paint: {
		"text-color": "#000000",
		"text-halo-color": "#ffffff",
		"text-halo-width": 1.5,
	},
} as const satisfies LayerProps;

export const pinsTookDownLayer = {
	id: "pins-layer-took-down",
	type: "circle",
	filter: ["!", ["has", "point_count"]],
	paint: {
		"circle-radius": 10,
		"circle-color": ["coalesce", ["get", "colorRgb"], colors.yellow.rgb],
		"circle-opacity": 0.4,
		"circle-stroke-width": 1.5,
		"circle-stroke-color": "#ffffff",
		"circle-stroke-opacity": 0.7,
	},
} as const satisfies LayerProps;

export const plannedClusterLayer = {
	id: "pins-cluster-planned",
	type: "circle",
	filter: ["has", "point_count"],
	paint: {
		"circle-radius": ["step", ["get", "point_count"], 20, 100, 30, 750, 40],
		"circle-color": createDominantColorExpression(
			(color) => colors[color].rgb,
			colors.yellow.rgb,
		),
		"circle-opacity": 0.18,
		"circle-stroke-width": 4,
		"circle-stroke-color": createDominantColorExpression(
			(color) => colors[color].rgb,
			colors.yellow.rgb,
		),
	},
} as const satisfies LayerProps;

const plannedClusterCountLayer = {
	id: "pins-cluster-count-planned",
	type: "symbol",
	filter: ["has", "point_count"],
	layout: {
		"text-field": "{point_count_abbreviated}",
		"text-font": ["DIN Offc Pro Medium", "Arial Unicode MS Bold"],
		"text-size": 16,
	},
	// The wash is sheer, so the halo rather than the fill carries the contrast.
	paint: {
		"text-color": "#000000",
		"text-halo-color": "#ffffff",
		"text-halo-width": 1.5,
	},
} as const satisfies LayerProps;

export const pinsPlannedLayer = {
	id: "pins-layer-planned",
	type: "circle",
	filter: ["!", ["has", "point_count"]],
	paint: {
		"circle-radius": 11,
		// A wash of the pin color keeps the hue readable where a bare ring would
		// disappear, without filling the marker in the way a hung pin is.
		"circle-color": ["coalesce", ["get", "colorRgb"], colors.yellow.rgb],
		"circle-opacity": 0.18,
		"circle-stroke-width": 3,
		"circle-stroke-color": ["coalesce", ["get", "colorRgb"], colors.yellow.rgb],
	},
} as const satisfies LayerProps;

// Taken down and planned pins are translucent. An opaque disc underneath keeps
// drawings from showing through, so these pins stay on top like the hung ones.
function createBackingLayer(id: string, pinRadius: number) {
	return {
		id,
		type: "circle",
		paint: {
			// Reaches under the stroke, but not past it.
			"circle-radius": [
				"case",
				["has", "point_count"],
				["step", ["get", "point_count"], 22, 100, 32, 750, 42],
				pinRadius,
			],
			"circle-color": "#ffffff",
		},
	} as const satisfies LayerProps;
}

export const tookDownBackingLayer = createBackingLayer(
	"pins-backing-took-down",
	11.5,
);
export const plannedBackingLayer = createBackingLayer(
	"pins-backing-planned",
	12.5,
);

function toFeature(pin: {
	_id: string;
	longitude: number;
	latitude: number;
	color?: string;
	hangAt?: number | null;
	tookDownAt?: number | null;
}): GeoJSON.Feature {
	return {
		type: "Feature",
		geometry: {
			type: "Point",
			coordinates: [pin.longitude, pin.latitude],
		},
		properties: {
			id: pin._id,
			colorKey: getPinColorKey(pin.color),
			colorRgb: colors[getPinColorKey(pin.color)].rgb,
			hangAt: pin.hangAt ?? null,
			tookDownAt: pin.tookDownAt ?? null,
		},
	};
}

function toGeoJSON(features: GeoJSON.Feature[]): GeoJSONSourceSpecification {
	return {
		type: "geojson",
		data: { type: "FeatureCollection", features },
	};
}

export default function PinsLayer() {
	const { campaignId } = useParams({ from: "/campaigns/$campaignId/" });

	const pins = useQuery(pinQueries.list(campaignId as Id<"campaigns">));

	const { pinFilter } = useAppStore(
		useShallow((state) => ({ pinFilter: state.pinFilter })),
	);

	const { hungGeoJSON, tookDownGeoJSON, plannedGeoJSON } = useMemo(() => {
		if (!pins.data) return {};

		const hung = pins.data
			.filter(
				(p) =>
					getPinStatus(p) === "hung" &&
					pinFilter.colors[normalizePinColor(p.color)],
			)
			.map((p) => toFeature(p));

		const tookDown = pins.data
			.filter(
				(p) =>
					getPinStatus(p) === "tookDown" &&
					pinFilter.colors[normalizePinColor(p.color)],
			)
			.map((p) => toFeature(p));

		const planned = pins.data
			.filter(
				(p) =>
					getPinStatus(p) === "planned" &&
					pinFilter.colors[normalizePinColor(p.color)],
			)
			.map((p) => toFeature(p));

		return {
			hungGeoJSON: toGeoJSON(hung),
			tookDownGeoJSON: toGeoJSON(tookDown),
			plannedGeoJSON: toGeoJSON(planned),
		};
	}, [pins.data, pinFilter.colors]);

	if (!hungGeoJSON || !tookDownGeoJSON || !plannedGeoJSON) return null;

	return (
		<>
			{pinFilter.tookDown && (
				<Source
					id={tookDownSourceId}
					cluster
					clusterMaxZoom={16}
					clusterRadius={30}
					clusterProperties={clusterColorProperties}
					{...tookDownGeoJSON}
				>
					<Layer {...tookDownBackingLayer} />
					<Layer {...tookDownClusterLayer} />
					<Layer {...tookDownClusterCountLayer} />
					<Layer {...pinsTookDownLayer} />
				</Source>
			)}
			{pinFilter.planned && (
				<Source
					id={plannedSourceId}
					cluster
					clusterMaxZoom={16}
					clusterRadius={30}
					clusterProperties={clusterColorProperties}
					{...plannedGeoJSON}
				>
					<Layer {...plannedBackingLayer} />
					<Layer {...plannedClusterLayer} />
					<Layer {...plannedClusterCountLayer} />
					<Layer {...pinsPlannedLayer} />
				</Source>
			)}
			{pinFilter.hung && (
				<Source
					id={hungSourceId}
					cluster
					clusterMaxZoom={16}
					clusterRadius={30}
					clusterProperties={clusterColorProperties}
					{...hungGeoJSON}
				>
					<Layer {...hungClusterLayer} />
					<Layer {...hungClusterCountLayer} />
					<Layer {...pinsUnclusteredPointLayer} />
				</Source>
			)}
		</>
	);
}
