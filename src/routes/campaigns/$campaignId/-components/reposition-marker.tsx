import { useQuery } from "@tanstack/react-query";
import type { Id } from "convex/_generated/dataModel";
import { MapPin } from "lucide-react";
import { Marker } from "react-map-gl/maplibre";

import { colors } from "@/colors";
import { pinQueries } from "@/queries/pins";
import { useAppStore } from "@/store/app-store";

import { normalizePinColor } from "../../../../../shared/pins";

// Rings the pin being moved and previews the picked but still unsaved position.
// Markers rather than map layers, so both stay visible when the pin itself is
// merged into a cluster.
export default function RepositionMarker({
	campaignId,
}: {
	campaignId: Id<"campaigns">;
}) {
	const { data: pins } = useQuery(pinQueries.list(campaignId));
	const mode = useAppStore((state) => state.mode);

	if (mode.mode !== "focused-pin" || !mode.reposition) return null;
	const pin = pins?.find((p) => p._id === mode.focusedPin.id);
	if (!pin) return null;

	const { position } = mode.reposition;
	// Saving moves the pin optimistically before the server confirms, so without
	// this check the ring would jump to the new position for a moment.
	const isAtPosition =
		pin.latitude === position?.latitude &&
		pin.longitude === position?.longitude;
	const color = colors[normalizePinColor(pin.color)].rgb;

	return (
		<>
			{!isAtPosition && (
				<Marker
					longitude={pin.longitude}
					latitude={pin.latitude}
					anchor="center"
					style={{ pointerEvents: "none" }}
				>
					<div
						className="size-14 rounded-full border-4 border-dashed ring-2 ring-white drop-shadow-md"
						style={{ borderColor: color }}
					>
						<span className="sr-only">Aktuelle Position</span>
					</div>
				</Marker>
			)}
			{position && (
				<Marker
					longitude={position.longitude}
					latitude={position.latitude}
					anchor="bottom"
					style={{ pointerEvents: "none" }}
				>
					<MapPin
						aria-label="Neue Position"
						className="size-10 text-white drop-shadow-md"
						fill={color}
					/>
				</Marker>
			)}
		</>
	);
}
