import { useQuery } from "@tanstack/react-query";
import { useMediaQuery } from "@uidotdev/usehooks";
import type { Campaign, Pin } from "convex/schema";
import { List } from "lucide-react";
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
import { cn } from "@/lib/utils";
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
const HEADING_HEIGHT_PX = 44;

const statuses = {
	hung: {
		heading: "hängen",
		title: "Aufgehängt",
		Icon: PinMarker,
		action: { label: "Plakat abhängen", Icon: RemovePin },
	},
	planned: {
		heading: "geplant",
		title: "Geplant",
		Icon: PinMarkerPlanned,
		action: { label: "Jetzt aufhängen", Icon: AddPin },
	},
	tookDown: {
		heading: "abgehängt",
		title: "Abgehängt",
		Icon: PinMarkerOff,
		action: { label: "Plakat wieder aufhängen", Icon: AddPin },
	},
} as const;
type PinStatus = keyof typeof statuses;

type Row =
	| { type: "heading"; status: PinStatus; count: number }
	| { type: "pin"; status: PinStatus; pin: Pin };

// Hanging posters come first: they are what is left to take down.
function toRows(pins: Pin[]): Row[] {
	return (["hung", "planned", "tookDown"] as const).flatMap((status) => {
		const group = pins.filter((pin) => getPinStatus(pin) === status);
		if (group.length === 0) return [];
		return [
			{ type: "heading" as const, status, count: group.length },
			...group.map((pin) => ({ type: "pin" as const, status, pin })),
		];
	});
}

// Says so when the settings hide some of the posters.
function describeCount(visible: number, total: number | undefined) {
	if (total == null) return "Lade Plakate …";
	if (total === 0) return "Noch keine Plakate";
	const format = (count: number) => count.toLocaleString("de-DE");
	return visible === total
		? `${format(total)} ${total === 1 ? "Plakat" : "Plakate"}`
		: `${format(visible)} von ${format(total)} ${total === 1 ? "Plakat" : "Plakaten"} sichtbar`;
}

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
	const rows = useMemo(() => toRows(pins), [pins]);

	function flyToPin(pin: Pin) {
		if (!map) return;
		map.flyTo({
			center: { lat: pin.latitude, lng: pin.longitude },
			zoom: map.getZoom() < 18 ? 18 : map.getZoom(),
			padding: {
				top: 0,
				// The details panel covers the bottom of the map.
				bottom: map.getContainer().clientHeight / 4,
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
			description={describeCount(pins.length, list.data?.length)}
			label="Plakate"
			mobileClassName="rounded-t-md w-full h-[70dvh]"
			trigger={
				<Button
					variant="ghost"
					size="icon-xl"
					onClick={() => {
						if (!open) setMode({ mode: "menu" });
					}}
				>
					<List className="size-5" />
					<span className="sr-only">Plakate</span>
				</Button>
			}
		>
			<VirtualScrollArea
				className="px-4"
				items={rows}
				getItemKey={(index) => {
					const row = rows[index];
					return row.type === "pin" ? row.pin._id : row.status;
				}}
				estimateSize={(index) =>
					rows[index].type === "pin"
						? ROW_HEIGHT_PX + ROW_GAP_PX
						: HEADING_HEIGHT_PX
				}
				renderItem={(row) => {
					if (row.type === "heading")
						return (
							<h3
								className="flex items-end pb-2 text-sm font-semibold tabular-nums"
								style={{ height: HEADING_HEIGHT_PX }}
							>
								{`${row.count.toLocaleString("de-DE")} ${row.status === "hung" && row.count === 1 ? "hängt" : statuses[row.status].heading}`}
							</h3>
						);
					const { pin, status } = row;
					const { Icon, title, action } = statuses[status];
					const ActionIcon = action.Icon;
					const time = pin.tookDownAt ?? pin.hangAt;
					return (
						<div
							className="flex items-center gap-2"
							style={{ height: ROW_HEIGHT_PX }}
						>
							<button
								type="button"
								onClick={() => {
									if (isSmallDevice) setOpen(false);
									setMode({
										mode: "focused-pin",
										focusedPin: { id: pin._id },
									});
									flyToPin(pin);
								}}
								className={cn(
									"flex min-w-0 grow cursor-pointer items-center gap-2 self-stretch text-left text-sm outline-offset-2 outline-foreground hover:bg-accent focus-visible:outline-2 active:bg-accent",
									status !== "hung" && "text-muted-foreground",
								)}
							>
								<span
									aria-hidden
									className={cn(
										"w-1.5 shrink-0 self-stretch",
										colors[normalizePinColor(pin.color)].bg,
									)}
								/>
								<Icon aria-hidden className="size-5 shrink-0" />
								<span className="grid min-w-0">
									<span className="font-medium">{title}</span>{" "}
									{time != null && (
										<span className="text-muted-foreground tabular-nums">
											{new Date(time).toLocaleString(navigator.language, {
												dateStyle: "short",
												timeStyle: "short",
											})}
										</span>
									)}
								</span>
							</button>

							<Tooltip>
								<TooltipTrigger asChild>
									<Button
										size="icon-xl"
										className="shadow-none"
										variant="outline"
										onClick={(e) => {
											// The poster moves to its new group right away, so the
											// second click of a double click would hit the next one.
											if (e.detail > 1) return;
											const mutation =
												status === "hung"
													? takeDownPinMutation
													: hangAgainPinMutation;
											mutation.mutate({ id: pin._id });
										}}
										disabled={pendingPinIds.has(pin._id)}
									>
										<ActionIcon />
										<span className="sr-only">{action.label}</span>
									</Button>
								</TooltipTrigger>
								<TooltipContent className="px-2 py-1 text-xs">
									{action.label}
								</TooltipContent>
							</Tooltip>
						</div>
					);
				}}
			/>
		</MapPanel>
	);
}
