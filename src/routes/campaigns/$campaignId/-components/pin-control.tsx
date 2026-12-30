import { useIsMutating } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { Id } from "convex/_generated/dataModel";
import { Locate, LocateOff } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { colors } from "@/colors";
import { Button } from "@/components/ui/button";
import { AddPin } from "@/icons";
import {
	hasFreshLocation,
	type UseGeolocationResult,
} from "@/lib/use-geolocation";
import { cn } from "@/lib/utils";
import { useAddPinMutation } from "@/queries/pins";
import { useAppStore } from "@/store/app-store";

import DrawingControl from "./drawing-control";
import MapDock from "./map-dock";
import PinColorPopover from "./pin-color-popover";

export default function PinControl({
	canSetPins,
	geolocation,
}: {
	canSetPins?: boolean;
	geolocation: UseGeolocationResult;
}) {
	const { campaignId } = useParams({ from: "/campaigns/$campaignId/" });
	const addPin = useAddPinMutation();
	const pendingPlans = useIsMutating({ mutationKey: ["add-planned-pin"] });
	const { mode, setMode, pinColor, setPinColor, pinFilter } = useAppStore(
		useShallow((state) => ({
			mode: state.mode,
			setMode: state.setMode,
			pinColor: state.pinColor,
			setPinColor: state.setPinColor,
			pinFilter: state.pinFilter,
		})),
	);
	const canPlan = pinFilter.planned && pinFilter.colors[pinColor];

	if (mode.mode === "drawing") return <DrawingControl tool={mode.tool} />;

	if (mode.mode === "planning") {
		return (
			<MapDock className="flex items-center gap-2 bg-background p-1 shadow-md max-sm:flex-col max-sm:items-stretch sm:pl-4">
				<output className="text-sm text-balance text-muted-foreground max-sm:px-3 max-sm:pt-2">
					{!canPlan
						? "Bitte geplante Plakate und eine Farbe in den Einstellungen einblenden."
						: pendingPlans
							? "Plakat wird gespeichert…"
							: "Klicke oder tippe auf die Karte, um ein Plakat zu planen."}
				</output>
				<div className="flex gap-1 paper-buttons">
					<PinColorPopover
						modal
						selectedColor={pinColor}
						onSelectColor={setPinColor}
					/>
					<Button
						variant="secondary"
						className="h-11 grow px-4"
						onClick={() => setMode({ mode: "none" })}
					>
						Beenden
					</Button>
				</div>
			</MapDock>
		);
	}

	if (!canSetPins || !hasFreshLocation(geolocation))
		return <LocationStatus geolocation={geolocation} />;

	if (!pinFilter.colors[pinColor])
		return (
			<MapDock centered className="bg-background shadow-md">
				<p className="px-4 py-3 text-sm">Keine Farbe ausgewählt</p>
			</MapDock>
		);

	// A poster of its own, in the color it will be hung in.
	return (
		<MapDock centered className="flex shadow-md focus-inside">
			<Button
				className={cn(
					// Narrower on the smallest phones, to stay clear of the map controls.
					"h-13 px-5 text-base font-bold max-[22rem]:text-sm max-[22rem]:has-[>svg]:px-2",
					colors[pinColor].bg,
					colors[pinColor].text,
				)}
				disabled={addPin.isPending}
				onClick={() => {
					if (
						!hasFreshLocation(geolocation) ||
						geolocation.latitude == null ||
						geolocation.longitude == null ||
						addPin.isPending
					)
						return;
					addPin.mutate({
						latitude: geolocation.latitude,
						longitude: geolocation.longitude,
						campaignId: campaignId as Id<"campaigns">,
						color: pinColor,
					});
				}}
			>
				<AddPin className="size-5" />{" "}
				{addPin.isPending ? "Speichere…" : "Plakat hängen"}
			</Button>
			<PinColorPopover
				selectedColor={pinColor}
				onSelectColor={setPinColor}
				className="size-13 border-l border-current/20 [&_svg]:size-6"
				disabled={addPin.isPending}
			/>
		</MapDock>
	);
}

// Takes the place of "Plakat hängen" as long as there is no position for it.
function LocationStatus({
	geolocation: { supported, loading, error, refreshLocation },
}: {
	geolocation: UseGeolocationResult;
}) {
	const canRetry = supported && !loading;
	const Icon = loading ? Locate : LocateOff;
	return (
		<MapDock
			centered
			className="flex items-center bg-background p-1 shadow-md paper-buttons max-sm:flex-col max-sm:items-stretch"
		>
			<output className="flex items-center gap-2 px-3 py-2 text-sm">
				<Icon className="size-5 shrink-0 text-muted-foreground" />
				{loading
					? "Standort wird ermittelt…"
					: error?.code === 1
						? "Bitte erlaube den Standortzugriff."
						: "Standort nicht verfügbar"}
			</output>
			{canRetry && (
				<Button
					variant="secondary"
					className="h-11 px-4"
					onClick={refreshLocation}
				>
					Erneut versuchen
				</Button>
			)}
		</MapDock>
	);
}
