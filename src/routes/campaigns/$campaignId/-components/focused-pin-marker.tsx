import { useQuery } from "@tanstack/react-query";
import type { Id } from "convex/_generated/dataModel";
import { Marker } from "react-map-gl/maplibre";

import { pinQueries } from "@/queries/pins";
import { useAppStore } from "@/store/app-store";

// Rings the pin whose details are open. A marker rather than a map layer, so it
// stays visible when the pin itself is merged into a cluster. While the pin is
// being moved, the RepositionMarker takes over.
export default function FocusedPinMarker({
	campaignId,
}: {
	campaignId: Id<"campaigns">;
}) {
	const { data: pins } = useQuery(pinQueries.list(campaignId));
	const mode = useAppStore((state) => state.mode);

	if (mode.mode !== "focused-pin" || mode.reposition) return null;
	const pin = pins?.find((p) => p._id === mode.focusedPin.id);
	if (!pin) return null;

	return (
		<Marker
			longitude={pin.longitude}
			latitude={pin.latitude}
			anchor="center"
			style={{ pointerEvents: "none" }}
		>
			<div className="size-13 rounded-full border-4 border-foreground ring-2 ring-white drop-shadow-md">
				<span className="sr-only">Ausgewähltes Plakat</span>
			</div>
		</Marker>
	);
}
