import { useMediaQuery } from "@uidotdev/usehooks";
import {
	LocateFixed,
	LocateOff,
	Minus,
	Navigation2,
	Pencil,
	Plus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMap } from "react-map-gl/maplibre";
import { toast } from "sonner";

import "maplibre-gl/dist/maplibre-gl.css";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { PinMarkerPlanned } from "@/icons";
import {
	type UseGeolocationResult,
	hasFreshLocation,
} from "@/lib/use-geolocation";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

import MapMoreMenu from "./map-more-menu";
import PinSettingsPopup from "./pin-settings";

export default function MapControls({
	geolocation,
}: {
	geolocation: UseGeolocationResult;
}) {
	const maps = useMap();
	// Rendered next to the map rather than inside it, so there is no current map.
	const map = maps.current ?? maps.default;
	const planning = useAppStore((state) => state.mode.mode === "planning");
	const drawing = useAppStore((state) => state.mode.mode === "drawing");
	const setMode = useAppStore((state) => state.setMode);
	const isSmallDevice = useMediaQuery("only screen and (max-width : 768px)");
	const moreRef = useRef<HTMLButtonElement>(null);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [bearing, setBearing] = useState(0);
	const [followMode, setFollowMode] = useState(false);

	const longitude = geolocation.longitude;
	const latitude = geolocation.latitude;
	const hasLocation = hasFreshLocation(geolocation);
	const locationLabel = !geolocation.supported
		? "Standortbestimmung nicht unterstützt"
		: geolocation.loading
			? "Standort wird ermittelt…"
			: "Standort erneut ermitteln";

	useEffect(() => {
		if (!map) {
			return;
		}

		const syncBearing = () => {
			setBearing(map.getBearing());
		};

		const onMoveStart = (e: { originalEvent?: Event }) => {
			if (e.originalEvent) {
				setFollowMode(false);
			}
		};

		syncBearing();
		map.on("rotate", syncBearing);
		map.on("movestart", onMoveStart);

		return () => {
			map.off("rotate", syncBearing);
			map.off("movestart", onMoveStart);
		};
	}, [map]);

	// The map opens on the campaign and only goes to the user's position on
	// request, as campaigns are also planned from somewhere else.
	const followModeRef = useRef(followMode);
	useEffect(() => {
		followModeRef.current = followMode;
	}, [followMode]);

	useEffect(() => {
		if (!map || latitude == null || longitude == null || !hasLocation) return;

		if (followModeRef.current) {
			map.easeTo({
				center: { lng: longitude, lat: latitude },
				padding: { top: 0, bottom: 0, left: 0, right: 0 },
				animate: true,
			});
		}
	}, [map, latitude, longitude, hasLocation]);

	function handleLocationError() {
		if (geolocation.error?.code === 1) {
			toast.error("Standortzugriff verweigert.", {
				description:
					"Bitte erlaube den Zugriff auf deinen Standort, um diese Funktion zu nutzen.",
				dismissible: true,
				closeButton: true,
			});
			return true;
		} else if (geolocation.error?.code === 2) {
			toast.error("Standort nicht gefunden.", {
				description:
					"Dein Gerät konnte deinen Standort nicht bestimmen. Bitte versuche es später erneut.",
				dismissible: true,
				closeButton: true,
			});
			return true;
		} else if (geolocation.error?.code === 3) {
			toast.error("Zeitüberschreitung bei Standortbestimmung.", {
				description:
					"Die Standortbestimmung hat zu lange gedauert. Bitte versuche es erneut.",
				dismissible: true,
				closeButton: true,
			});
			return true;
		}

		return false;
	}

	function handleLocationButtonClick() {
		if (
			latitude == null ||
			longitude == null ||
			!hasFreshLocation(geolocation)
		) {
			handleLocationError();
			// Go there as soon as the position is known.
			setFollowMode(true);
			geolocation.refreshLocation();
			return;
		}

		if (followMode) {
			setFollowMode(false);
		} else {
			setFollowMode(true);
			map?.flyTo({
				center: { lng: longitude, lat: latitude },
				padding: { top: 0, bottom: 0, left: 0, right: 0 },
				animate: true,
			});
		}
	}

	return (
		<div className="absolute bottom-10 right-2 grid gap-2 pointer-events-none *:pointer-events-auto">
			<div
				className={cn(
					"grid bg-background p-1 shadow-md transition-all transition-discrete duration-400 paper-buttons",
					{
						// Hidden for taps as well, so they reach the map.
						"invisible opacity-0 delay-500": bearing === 0,
					},
				)}
			>
				<Tooltip>
					<TooltipTrigger asChild>
						<Button
							variant="ghost"
							size="icon-xl"
							onClick={() =>
								map?.easeTo({
									bearing: 0,
									animate: true,
								})
							}
						>
							<Navigation2
								className="size-5 fill-current transition-transform"
								style={{ transform: `rotate(${-bearing}deg)` }}
							/>
							<span className="sr-only">Kompass nach Norden</span>
						</Button>
					</TooltipTrigger>
					<TooltipContent className="px-2 py-1 text-xs" side="left">
						Nach Norden ausrichten
					</TooltipContent>
				</Tooltip>
			</div>

			{isSmallDevice ? (
				<div className="bg-background p-1 shadow-md paper-buttons">
					<MapMoreMenu
						triggerRef={moreRef}
						onOpenSettings={() => setSettingsOpen(true)}
					/>
					<PinSettingsPopup
						open={settingsOpen}
						onOpenChange={setSettingsOpen}
						openedBy={moreRef}
					/>
				</div>
			) : (
				<div className="grid gap-1 bg-background p-1 shadow-md paper-buttons">
					<PinSettingsPopup
						open={settingsOpen}
						onOpenChange={setSettingsOpen}
					/>
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant={planning ? "default" : "ghost"}
								size="icon-xl"
								aria-pressed={planning}
								onClick={() =>
									setMode({ mode: planning ? "none" : "planning" })
								}
							>
								<PinMarkerPlanned className="size-5" />
								<span className="sr-only">Planen</span>
							</Button>
						</TooltipTrigger>
						<TooltipContent className="px-2 py-1 text-xs" side="left">
							Planen
						</TooltipContent>
					</Tooltip>
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant={drawing ? "default" : "ghost"}
								size="icon-xl"
								aria-pressed={drawing}
								onClick={() =>
									setMode(
										drawing
											? { mode: "none" }
											: { mode: "drawing", tool: "pen" },
									)
								}
							>
								<Pencil className="size-5" />
								<span className="sr-only">Zeichnen</span>
							</Button>
						</TooltipTrigger>
						<TooltipContent className="px-2 py-1 text-xs" side="left">
							Zeichnen
						</TooltipContent>
					</Tooltip>
				</div>
			)}
			<div className="grid gap-1 bg-background p-1 shadow-md paper-buttons">
				<Tooltip>
					<TooltipTrigger asChild>
						<Button
							variant="ghost"
							size="icon-xl"
							onClick={() => map?.zoomIn({ animate: true })}
						>
							<Plus className="size-5" />
							<span className="sr-only">Hineinzoomen</span>
						</Button>
					</TooltipTrigger>
					<TooltipContent className="px-2 py-1 text-xs" side="left">
						Hineinzoomen
					</TooltipContent>
				</Tooltip>
				<Tooltip>
					<TooltipTrigger asChild>
						<Button
							variant="ghost"
							size="icon-xl"
							onClick={() => map?.zoomOut({ animate: true })}
						>
							<Minus className="size-5" />
							<span className="sr-only">Herauszoomen</span>
						</Button>
					</TooltipTrigger>
					<TooltipContent className="px-2 py-1 text-xs" side="left">
						Herauszoomen
					</TooltipContent>
				</Tooltip>
				{!hasLocation ? (
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant="ghost"
								size="icon-xl"
								onClick={handleLocationButtonClick}
								disabled={geolocation.loading || !geolocation.supported}
							>
								<LocateOff className="size-5" />
								<span className="sr-only">{locationLabel}</span>
							</Button>
						</TooltipTrigger>
						<TooltipContent className="px-2 py-1 text-xs" side="left">
							{locationLabel}
						</TooltipContent>
					</Tooltip>
				) : (
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant={followMode ? "default" : "ghost"}
								size="icon-xl"
								onClick={handleLocationButtonClick}
							>
								<LocateFixed className="size-5" />
								<span className="sr-only">
									{followMode ? "Folgemodus deaktivieren" : "Zentriere Karte"}
								</span>
							</Button>
						</TooltipTrigger>
						<TooltipContent className="px-2 py-1 text-xs" side="left">
							{followMode ? "Folgemodus deaktivieren" : "Zentriere Karte"}
						</TooltipContent>
					</Tooltip>
				)}
			</div>
		</div>
	);
}
