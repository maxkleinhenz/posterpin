import { useMediaQuery } from "@uidotdev/usehooks";
import { Eraser, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/button";
import { useAppStore } from "@/store/app-store";

import { penWidths } from "../../../../../shared/drawings";
import PinColorPopover from "./pin-color-popover";

export default function DrawingControl({ tool }: { tool: "pen" | "eraser" }) {
	const {
		setMode,
		pinColor,
		setPinColor,
		penWidth,
		setPenWidth,
		isColorVisible,
	} = useAppStore(
		useShallow((state) => ({
			setMode: state.setMode,
			pinColor: state.pinColor,
			setPinColor: state.setPinColor,
			penWidth: state.penWidth,
			setPenWidth: state.setPenWidth,
			isColorVisible: state.pinFilter.colors[state.pinColor],
		})),
	);
	const isTouch = useMediaQuery("(pointer: coarse)");
	const panHint = isTouch
		? "Zwei Finger bewegen die Karte."
		: "Mit gedrückter Leertaste oder mittlerer Maustaste bewegst du die Karte.";
	const erasing = tool === "eraser";

	return (
		<div className="absolute bottom-10 inset-x-0 flex pl-2 pr-16 sm:px-16 flex-col items-center gap-2 pointer-events-none *:pointer-events-auto">
			<output className="bg-blue-600 text-white text-center text-sm px-4 py-2 rounded-md shadow-md">
				{erasing
					? `Tippe auf Zeichnungen oder ziehe darüber, um sie zu löschen. ${panHint}`
					: !isColorVisible
						? "Bitte eine Farbe in den Einstellungen einblenden."
						: `Ziehe für eine Linie, tippe für einen Punkt. ${panHint}`}
			</output>
			<div className="flex flex-wrap items-center justify-center gap-1 p-1 bg-background rounded-md shadow-md">
				{penWidths.map(({ value, label }) => {
					const selected = !erasing && penWidth === value;
					return (
						<Button
							key={value}
							variant={selected ? "default" : "ghost"}
							size="icon-lg"
							aria-label={`Strichstärke: ${label}`}
							aria-pressed={selected}
							onClick={() => {
								setPenWidth(value);
								setMode({ mode: "drawing", tool: "pen" });
							}}
						>
							<span
								className="w-5 rounded-full bg-current"
								style={{ height: value }}
							/>
						</Button>
					);
				})}
				<Button
					variant={erasing ? "default" : "ghost"}
					size="icon-lg"
					aria-label="Radierer"
					aria-pressed={erasing}
					onClick={() =>
						setMode({ mode: "drawing", tool: erasing ? "pen" : "eraser" })
					}
				>
					<Eraser className="size-5" />
				</Button>
				<PinColorPopover
					selectedColor={pinColor}
					onSelectColor={(color) => {
						setPinColor(color);
						setMode({ mode: "drawing", tool: "pen" });
					}}
					description="Wähle eine Farbe für den Stift aus."
					wheelClassName="size-6"
				/>
				<Button
					variant="ghost"
					className="h-10 border-l rounded-l-none max-sm:px-3"
					onClick={() => setMode({ mode: "none" })}
				>
					<X className="size-5 sm:hidden" />
					<span className="max-sm:sr-only">Beenden</span>
				</Button>
			</div>
		</div>
	);
}
