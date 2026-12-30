import { useIsMutating, useSuspenseQuery } from "@tanstack/react-query";
import {
	ClientOnly,
	createFileRoute,
	notFound,
	useNavigate,
} from "@tanstack/react-router";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Id } from "convex/_generated/dataModel";
import type { Campaign } from "convex/schema";
import { ArrowLeft } from "lucide-react";
import type { GeoJSONSource } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useState } from "react";
import MapLibre, {
	type LngLatLike,
	type MapLayerMouseEvent,
	MapProvider,
	Marker,
} from "react-map-gl/maplibre";
import { useShallow } from "zustand/react/shallow";

import { getPrimaryStyle } from "@/colors";
import { Pending } from "@/components/Pending";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { env } from "@/env";
import { mapCursors } from "@/lib/map-cursors";
import { hasFreshLocation, useGeolocation } from "@/lib/use-geolocation";
import { campaignsQueries } from "@/queries/campaigns";
import { pinQueries, useAddPlannedPinMutation } from "@/queries/pins";
import { type Mode, useAppStore } from "@/store/app-store";
import { getMapStyleUrl, useMapSettings } from "@/store/map-settings";

import { normalizePinColor } from "../../../../shared/pins";
import DrawingLayer from "./-components/drawing-layer";
import EditCampaign from "./-components/edit-campaign";
import FocusedPinMarker from "./-components/focused-pin-marker";
import AccuracyCricle from "./-components/map-accuracy-cricle";
import MapControls from "./-components/map-control";
import { MapSheetLayout, MapViewport } from "./-components/map-sheet-layout";
import MenuSheet from "./-components/menu-sheet";
import PinControl from "./-components/pin-control";
import PinDetailsSheet from "./-components/pin-details-sheet";
import PinsLayer, {
	hungClusterLayer,
	hungSourceId,
	pinsPlannedLayer,
	pinsTookDownLayer,
	pinsUnclusteredPointLayer,
	plannedClusterLayer,
	plannedSourceId,
	tookDownClusterLayer,
	tookDownSourceId,
} from "./-components/pin-layer";
import RepositionMarker from "./-components/reposition-marker";

const clusterSourceMap: Record<string, string> = {
	[hungClusterLayer.id]: hungSourceId,
	[tookDownClusterLayer.id]: tookDownSourceId,
	[plannedClusterLayer.id]: plannedSourceId,
};

const interactiveLayerIds = [
	hungClusterLayer.id,
	tookDownClusterLayer.id,
	plannedClusterLayer.id,
	pinsUnclusteredPointLayer.id,
	pinsTookDownLayer.id,
	pinsPlannedLayer.id,
] as const;

// A finger never holds perfectly still, so allow a few pixels of travel before
// a tap stops counting as a click.
const CLICK_TOLERANCE_PX = 8;

export const Route = createFileRoute("/campaigns/$campaignId/")({
	component: RouteComponent,
	// Without it, a tap on a campaign seems to do nothing on a slow connection.
	pendingComponent: Pending,
	pendingMs: 200,
	pendingMinMs: 300,
	loader: async ({ params, context: { queryClient } }) => {
		const campaign = await queryClient.ensureQueryData(
			campaignsQueries.getById(params.campaignId),
		);
		if (!campaign) throw notFound();
		await queryClient.ensureQueryData(pinQueries.list(campaign._id));
	},
});

function RouteComponent() {
	const campaignId = Route.useParams().campaignId as Id<"campaigns">;
	const campaign = useSuspenseQuery(campaignsQueries.getById(campaignId));

	if (campaign.data == null) throw notFound();

	return (
		<ClientOnly>
			<MapComponent campaign={campaign.data} />
		</ClientOnly>
	);
}

function MapComponent({ campaign }: { campaign: Campaign }) {
	const navigate = useNavigate();
	const mapStyle = useMapSettings((state) => state.mapStyle);

	const [hoverCursor, setHoverCursor] = useState<{
		mode: Mode;
		cursor: string;
	} | null>(null);

	const { mode, setMode, pinColor, pinFilter } = useAppStore(
		useShallow((state) => ({
			mode: state.mode,
			setMode: state.setMode,
			pinColor: state.pinColor,
			pinFilter: state.pinFilter,
		})),
	);
	const addPlannedPinMutation = useAddPlannedPinMutation();
	const pendingPlans = useIsMutating({ mutationKey: ["add-planned-pin"] });

	const geolocation = useGeolocation({
		enableHighAccuracy: true,
		maximumAge: 10000,
		timeout: 15000,
		autoStart: true,
	});

	const reposition = mode.mode === "focused-pin" ? mode.reposition : undefined;

	const cursor =
		hoverCursor?.mode === mode
			? hoverCursor.cursor
			: mode.mode === "drawing"
				? mapCursors[mode.tool]
				: mode.mode === "planning"
					? mapCursors.planning
					: reposition
						? mapCursors.reposition
						: "grab";

	async function onMapClick(e: MapLayerMouseEvent) {
		// The drawing layer handles its own input, and pins must not get in the way.
		if (mode.mode === "drawing") return;

		// Every click picks a spot here, even on top of other pins or clusters.
		// Nothing is stored yet: the details panel asks to save or cancel.
		if (mode.mode === "focused-pin" && mode.reposition) {
			setMode({
				...mode,
				reposition: {
					position: { latitude: e.lngLat.lat, longitude: e.lngLat.lng },
				},
			});
			return;
		}

		const map = e.target;
		const feature = e.features?.[0];

		const sourceId = feature?.layer?.id && clusterSourceMap[feature.layer.id];
		if (sourceId) {
			const clusterId = feature.properties?.cluster_id as number;
			if (clusterId) {
				const source = map.getSource(sourceId) as GeoJSONSource;
				const zoom = await source.getClusterExpansionZoom(clusterId);
				map.easeTo({
					zoom,
					center: (feature.geometry as GeoJSON.Point).coordinates as LngLatLike,
				});
			}
			return;
		}

		if (
			feature?.layer?.id === pinsUnclusteredPointLayer.id ||
			feature?.layer?.id === pinsTookDownLayer.id ||
			feature?.layer?.id === pinsPlannedLayer.id
		) {
			setMode({
				mode: "focused-pin",
				focusedPin: { id: feature.properties?.id as Id<"pins"> },
			});

			const bottomPadding = map.getContainer().clientHeight / 4;
			map.flyTo({
				center: (feature.geometry as GeoJSON.Point).coordinates as LngLatLike,
				zoom: map.getZoom() < 18 ? 18 : map.getZoom(),
				padding: { top: 0, bottom: bottomPadding, left: 0, right: 0 },
			});
			return;
		}

		if (
			mode.mode === "planning" &&
			pinFilter.planned &&
			pinFilter.colors[pinColor] &&
			pendingPlans === 0
		) {
			addPlannedPinMutation.mutate({
				latitude: e.lngLat.lat,
				longitude: e.lngLat.lng,
				campaignId: campaign._id,
				color: pinColor,
			});
		}
	}

	function onMouseEnter(e: MapLayerMouseEvent) {
		if (reposition || mode.mode === "drawing") return;
		const feature = e.features?.[0];
		if (interactiveLayerIds.some((layerId) => layerId === feature?.layer.id)) {
			setHoverCursor({
				mode,
				cursor: "pointer",
			});
		}
	}

	function onMouseLeave() {
		setHoverCursor(null);
	}

	const hasLocation = hasFreshLocation(geolocation);
	const initialCenter = {
		longitude: campaign.longitude,
		latitude: campaign.latitude,
	};

	return (
		<MapProvider>
			<MapSheetLayout>
				<MapViewport>
					<MapLibre
						workerUrl={maplibreWorkerUrl}
						initialViewState={{
							...initialCenter,
							zoom: 16,
						}}
						// dragRotate={false}
						pitchWithRotate={false}
						keyboard={true}
						// Two quick taps are two points while drawing.
						doubleClickZoom={mode.mode !== "drawing"}
						// Two fingers have to pan while drawing, in every direction.
						touchPitch={mode.mode !== "drawing"}
						clickTolerance={CLICK_TOLERANCE_PX}
						style={{ width: "100%", height: "100%" }}
						mapStyle={getMapStyleUrl(mapStyle, env.VITE_MAPTILER_KEY)}
						interactiveLayerIds={interactiveLayerIds as unknown as string[]}
						cursor={cursor}
						onClick={onMapClick}
						onMouseEnter={onMouseEnter}
						onMouseLeave={onMouseLeave}
					>
						<AccuracyCricle geolocation={geolocation} />
						{hasLocation &&
							geolocation.latitude != null &&
							geolocation.longitude != null && (
								<Marker
									longitude={geolocation.longitude}
									latitude={geolocation.latitude}
									anchor="center"
								>
									<div className="size-5 rounded-full bg-blue-600 border-2 border-white shadow-md"></div>
								</Marker>
							)}
						<DrawingLayer campaignId={campaign._id} />
						<PinsLayer />
						<FocusedPinMarker campaignId={campaign._id} />
						<RepositionMarker campaignId={campaign._id} />
					</MapLibre>
				</MapViewport>
				{/* The map chrome sits outside the viewport: the viewport is pinned
				    while a panel slides, and these have to follow the shrinking map
				    area frame by frame instead. */}
				<div
					// The title and what is switched on have the campaign's color.
					className="contents"
					style={getPrimaryStyle(normalizePinColor(campaign.color))}
				>
					<MapControls geolocation={geolocation} />
					<PinControl canSetPins={hasLocation} geolocation={geolocation} />
					{/* The same gap to the edges as the map controls. On phones it is as wide
					    as the screen, and 768px is still a phone, like for them. */}
					<div className="absolute top-2 left-2 flex max-w-[calc(100%-1rem)] items-center max-[769px]:right-2 bg-primary p-1 text-primary-foreground shadow-md focus-inside [&>button]:hover:bg-primary-foreground/10 [&>button]:hover:text-primary-foreground">
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									variant="ghost"
									size="icon-xl"
									aria-label="Zurück zu den Kampagnen"
									onClick={() => navigate({ to: "/" })}
								>
									<ArrowLeft className="size-5" />
								</Button>
							</TooltipTrigger>
							<TooltipContent className="px-2 py-1 text-xs" side="bottom">
								Zurück
							</TooltipContent>
						</Tooltip>
						<MenuSheet campaign={campaign} />
						<h1 className="mr-1 ml-2 grow truncate text-lg font-bold tracking-tight md:text-xl">
							{campaign.name}
						</h1>
						<EditCampaign campaign={campaign} />
					</div>
				</div>
				<PinDetailsSheet />
			</MapSheetLayout>
		</MapProvider>
	);
}
