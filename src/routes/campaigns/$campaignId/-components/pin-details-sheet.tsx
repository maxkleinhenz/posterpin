import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import type { Id } from "convex/_generated/dataModel";
import { Move } from "lucide-react";
import { useEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import { AddPin, RemovePin } from "@/icons";
import {
	pinQueries,
	useHangAgainPinMutation,
	useRemovePinMutation,
	useTakeDownPinMutation,
	useUpdatePinColorMutation,
	useUpdatePinPositionMutation,
} from "@/queries/pins";
import { useAppStore } from "@/store/app-store";

import { getPinStatus, normalizePinColor } from "../../../../../shared/pins";
import PinColorPopover from "./pin-color-popover";

export default function PinDetailsSheet() {
	const { campaignId } = useParams({ from: "/campaigns/$campaignId/" });
	const { data: pins } = useQuery(
		pinQueries.list(campaignId as Id<"campaigns">),
	);
	const takeDown = useTakeDownPinMutation();
	const hangAgain = useHangAgainPinMutation();
	const remove = useRemovePinMutation();
	const updateColor = useUpdatePinColorMutation();
	const updatePosition = useUpdatePinPositionMutation();
	const { mode, setMode } = useAppStore(
		useShallow((state) => ({ mode: state.mode, setMode: state.setMode })),
	);
	const pin =
		mode.mode === "focused-pin"
			? pins?.find((p) => p._id === mode.focusedPin.id)
			: undefined;
	const busy =
		takeDown.isPending ||
		hangAgain.isPending ||
		remove.isPending ||
		updateColor.isPending ||
		updatePosition.isPending;
	const reposition = mode.mode === "focused-pin" ? mode.reposition : undefined;
	const status = pin ? getPinStatus(pin) : null;

	// The panel is dismissed on click, after the map has handled that click.
	// Remember the mode from the press to notice when the map changed it.
	const modeAtPress = useRef(mode);
	useEffect(() => {
		const remember = () => {
			modeAtPress.current = useAppStore.getState().mode;
		};
		document.addEventListener("pointerdown", remember, true);
		return () => document.removeEventListener("pointerdown", remember, true);
	}, []);

	function close() {
		setMode({ mode: "none" });
	}
	function closeIfStillSelected(id: Id<"pins">) {
		const current = useAppStore.getState().mode;
		if (current.mode === "focused-pin" && current.focusedPin.id === id) close();
	}
	function startReposition(id: Id<"pins">) {
		setMode({
			mode: "focused-pin",
			focusedPin: { id },
			reposition: { position: null },
		});
	}
	function stopReposition(id: Id<"pins">) {
		setMode({ mode: "focused-pin", focusedPin: { id } });
	}
	function savePosition(id: Id<"pins">) {
		if (!reposition?.position) return;
		updatePosition.mutate(
			{ id, ...reposition.position },
			{
				onSuccess: () => {
					// Keep going if the pin lost focus or another spot was picked
					// while saving.
					const current = useAppStore.getState().mode;
					if (
						current.mode === "focused-pin" &&
						current.reposition === reposition
					)
						stopReposition(id);
				},
			},
		);
	}
	const eventTime = pin?.tookDownAt ?? pin?.hangAt;
	const description = !pin
		? busy
			? "Wird gespeichert…"
			: "Dieses Plakat ist nicht mehr verfügbar."
		: reposition
			? reposition.position
				? "Speichere die neue Position oder wähle eine andere Stelle."
				: "Klicke oder tippe auf die Karte, um die neue Position zu wählen."
			: status === "planned"
				? "Noch nicht aufgehängt (geplant)"
				: `${status === "tookDown" ? "Abgehangen" : "Gehangen"} am ${new Date(eventTime ?? 0).toLocaleString(navigator.language, { dateStyle: "short", timeStyle: "short" })}`;

	return (
		<Sheet
			open={mode.mode === "focused-pin"}
			onOpenChange={(open) => {
				if (!open) close();
			}}
			modal={false}
		>
			<SheetContent
				side="bottom"
				className="rounded-t-md w-full max-w-160 left-1/2 -translate-x-1/2 max-h-[80dvh] overflow-y-auto"
				onPointerDownOutside={(e) => {
					// Selecting a pin on the map must not close its panel again.
					if (useAppStore.getState().mode !== modeAtPress.current)
						e.preventDefault();
				}}
				onInteractOutside={(e) => {
					// Picking a spot on the map must not dismiss the panel.
					if (reposition) e.preventDefault();
				}}
				onEscapeKeyDown={(e) => {
					if (!reposition || !pin) return;
					e.preventDefault();
					if (!busy) stopReposition(pin._id);
				}}
			>
				<SheetHeader>
					<SheetTitle>Plakat</SheetTitle>
					<SheetDescription>{description}</SheetDescription>
				</SheetHeader>
				{pin && reposition && (
					<div
						className="flex flex-wrap items-center gap-2 p-4"
						aria-busy={busy}
					>
						<Button
							disabled={busy || !reposition.position}
							onClick={() => savePosition(pin._id)}
						>
							{updatePosition.isPending ? "Speichere…" : "Speichern"}
						</Button>
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => stopReposition(pin._id)}
						>
							Abbrechen
						</Button>
					</div>
				)}
				{pin && !reposition && (
					<>
						<div
							className="flex flex-wrap items-center gap-2 p-4"
							aria-busy={busy}
						>
							{status === "hung" ? (
								<Button
									variant="destructive"
									disabled={busy}
									onClick={() =>
										takeDown.mutate(
											{ id: pin._id },
											{ onSuccess: () => closeIfStillSelected(pin._id) },
										)
									}
								>
									<RemovePin /> Plakat abhängen
								</Button>
							) : (
								<Button
									disabled={busy}
									onClick={() =>
										hangAgain.mutate(
											{ id: pin._id },
											{ onSuccess: () => closeIfStillSelected(pin._id) },
										)
									}
								>
									<AddPin />{" "}
									{status === "planned"
										? "Jetzt aufhängen"
										: "Plakat wieder aufhängen"}
								</Button>
							)}
							{status === "planned" && (
								<Button
									variant="destructive"
									disabled={busy}
									onClick={() =>
										remove.mutate(pin._id, {
											onSuccess: () => closeIfStillSelected(pin._id),
										})
									}
								>
									<RemovePin /> Löschen
								</Button>
							)}
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => startReposition(pin._id)}
							>
								<Move /> Verschieben
							</Button>
							<PinColorPopover
								selectedColor={normalizePinColor(pin.color)}
								disabled={busy}
								onSelectColor={(color) =>
									updateColor.mutate({ id: pin._id, color })
								}
								wheelClassName="size-5"
							/>
						</div>
					</>
				)}
			</SheetContent>
		</Sheet>
	);
}
