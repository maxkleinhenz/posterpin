import { useQuery } from "@tanstack/react-query";
import { useMediaQuery } from "@uidotdev/usehooks";
import type { Id } from "convex/_generated/dataModel";
import type { Campaign } from "convex/schema";
import { Focus, Menu } from "lucide-react";
import { useMemo, useState } from "react";
import { useMap } from "react-map-gl/maplibre";
import { useShallow } from "zustand/react/shallow";

import { colors } from "@/colors";
import { Button } from "@/components/ui/button";
import { VirtualScrollArea } from "@/components/ui/scroll-area";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import {
	AddPin,
	PinMarker,
	PinMarkerOff,
	PinMarkerPlanned,
	RemovePin,
} from "@/icons";

import "maplibre-gl/dist/maplibre-gl.css";
import {
	pinQueries,
	useHangAgainPinMutation,
	usePendingPinStatusIds,
	useTakeDownPinMutation,
} from "@/queries/pins";
import { useAppStore } from "@/store/app-store";

import { getPinStatus, normalizePinColor } from "../../../../../shared/pins";
import { MapPanel } from "./map-panel";

// Fits a date that wraps. The gap keeps the color lines of neighboring rows
// apart, which would look like a single one otherwise.
const ROW_HEIGHT_PX = 64;
const ROW_GAP_PX = 12;

export default function MenuSheet({ campaign }: { campaign: Campaign }) {
	const maps = useMap();
	const map = maps.current ?? maps.default;

	const list = useQuery(pinQueries.list(campaign._id));
	const takeDownPinMutation = useTakeDownPinMutation();
	const hangAgainPinMutation = useHangAgainPinMutation();
	const isSmallDevice = useMediaQuery("only screen and (max-width : 768px)");

	const pendingPinIds = usePendingPinStatusIds();

	const [open, setOpen] = useState(false);
	const { setMode, pinFilter } = useAppStore(
		useShallow((state) => ({
			setMode: state.setMode,
			pinFilter: state.pinFilter,
		})),
	);

	const pins = useMemo(() => {
		if (!list.data) return [];
		return list.data.filter(
			(pin) =>
				pinFilter.colors[normalizePinColor(pin.color)] &&
				pinFilter[getPinStatus(pin)],
		);
	}, [list.data, pinFilter]);

	// `covered` is the share of the map a panel hides at the bottom.
	function flyToPin(
		pin: { latitude: number; longitude: number },
		covered: number,
	) {
		if (!map) return;
		map.flyTo({
			center: { lat: pin.latitude, lng: pin.longitude },
			zoom: map.getZoom() < 18 ? 18 : map.getZoom(),
			padding: {
				top: 0,
				bottom: map.getContainer().clientHeight * covered,
				left: 0,
				right: 0,
			},
		});
	}

	return (
		<MapPanel
			side="left"
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen && useAppStore.getState().mode.mode === "menu") {
					setMode({ mode: "none" });
				}
				setOpen(nextOpen);
			}}
			title={campaign.name}
			description={<>Insgesamt {pins.length} Plakate</>}
			label="Menü"
			mobileClassName="rounded-t-md w-full h-[70dvh]"
			trigger={
				<Button
					variant="ghost"
					size="icon-xl"
					onClick={() => {
						if (!open) setMode({ mode: "menu" });
					}}
				>
					<Menu className="size-5" />
					<span className="sr-only">Menü</span>
				</Button>
			}
		>
			<VirtualScrollArea
				className="px-4"
				items={pins}
				getItemKey={(index) => pins[index]._id}
				estimateSize={() => ROW_HEIGHT_PX + ROW_GAP_PX}
				renderItem={(item) => {
					const pin =
						item.hangAt == null && item.tookDownAt == null
							? {
									icon: <PinMarkerPlanned className="size-5" />,
									label: "Geplant",
									muted: true,
									strike: false,
									actionIcon: <AddPin />,
									actionLabel: "Jetzt aufhängen",
									onAction: () =>
										hangAgainPinMutation.mutate({
											id: item._id as Id<"pins">,
										}),
								}
							: item.tookDownAt != null
								? {
										icon: <PinMarkerOff className="size-5" />,
										label: `Abgehängt am ${new Date(
											item.tookDownAt,
										).toLocaleString(navigator.language, {
											dateStyle: "short",
											timeStyle: "short",
										})}`,
										muted: true,
										strike: true,
										actionIcon: <AddPin />,
										actionLabel: "Plakat wieder aufhängen",
										onAction: () =>
											hangAgainPinMutation.mutate({
												id: item._id as Id<"pins">,
											}),
									}
								: {
										icon: <PinMarker className="size-5" />,
										label: `Aufgehängt am ${new Date(
											item.hangAt ?? "",
										).toLocaleString(navigator.language, {
											dateStyle: "short",
											timeStyle: "short",
										})}`,
										muted: false,
										strike: false,
										actionIcon: <RemovePin />,
										actionLabel: "Plakat abhängen",
										onAction: () =>
											takeDownPinMutation.mutate({
												id: item._id as Id<"pins">,
											}),
									};
					return (
						<div
							className="grid grid-cols-[6px_1fr_auto] items-center gap-2"
							style={{ height: ROW_HEIGHT_PX }}
						>
							<div
								className={`self-stretch ${colors[normalizePinColor(item.color)].bg}`}
							/>
							<div className={pin.muted ? "text-muted-foreground" : ""}>
								<div className="flex gap-1 items-center">
									{pin.icon}
									<button
										type="button"
										onClick={() => {
											if (isSmallDevice) setOpen(false);
											setMode({
												mode: "focused-pin",
												focusedPin: { id: item._id },
											});
											flyToPin(item, 0.25);
										}}
										className={`underline focus-visible:outline-2 line-clamp-1 text-sm leading-snug font-medium underline-offset-4${pin.strike ? " line-through" : ""}`}
									>
										Plakatdetails
									</button>
								</div>
								<p
									className={`line-clamp-2 text-left text-sm leading-normal font-normal${pin.muted ? "" : " text-muted-foreground"}`}
								>
									{pin.label}
								</p>
							</div>

							<div className="inline-flex w-fit -space-x-px rounded-md rtl:space-x-reverse">
								<Tooltip>
									<TooltipTrigger asChild>
										<Button
											size="icon-xl"
											className="rounded-none rounded-l-md shadow-none focus-visible:z-10"
											variant="outline"
											onClick={() => flyToPin(item, isSmallDevice ? 0.65 : 0)}
										>
											<Focus />
											<span className="sr-only">Zentriere Plakat</span>
										</Button>
									</TooltipTrigger>
									<TooltipContent className="px-2 py-1 text-xs">
										Zentriere Plakat
									</TooltipContent>
								</Tooltip>
								<Tooltip>
									<TooltipTrigger asChild>
										<Button
											size="icon-xl"
											className="rounded-none rounded-r-md shadow-none focus-visible:z-10"
											variant="outline"
											onClick={pin.onAction}
											disabled={pendingPinIds.has(item._id)}
										>
											{pin.actionIcon}
											<span className="sr-only">{pin.actionLabel}</span>
										</Button>
									</TooltipTrigger>
									<TooltipContent className="px-2 py-1 text-xs">
										{pin.actionLabel}
									</TooltipContent>
								</Tooltip>
							</div>
						</div>
					);
				}}
			/>
		</MapPanel>
	);
}
