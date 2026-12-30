import { useMediaQuery } from "@uidotdev/usehooks";
import { Circle, Eraser, Pencil, Pentagon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/button";
import { type DrawingTool, useAppStore } from "@/store/app-store";

import { penWidths } from "../../../../../shared/drawings";
import MapDock from "./map-dock";
import PinColorPopover from "./pin-color-popover";

const drawingTools = [
	{
		value: "pen",
		label: "Stift",
		Icon: Pencil,
		hint: "Ziehe für eine Linie, tippe für einen Punkt.",
	},
	{
		value: "circle",
		label: "Kreis",
		Icon: Circle,
		hint: "Ziehe vom Mittelpunkt nach außen für einen Kreis.",
	},
	{
		value: "polygon",
		label: "Fläche",
		Icon: Pentagon,
		hint: "Tippe die Ecken der Fläche an und zum Abschließen wieder die erste.",
	},
] as const;

export default function DrawingControl({ tool }: { tool: DrawingTool }) {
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
	// Picking a color or width puts the eraser away, but keeps any other tool.
	const activeTool =
		drawingTools.find(({ value }) => value === tool) ?? drawingTools[0];
	const draw = () => setMode({ mode: "drawing", tool: activeTool.value });

	return (
		<MapDock className="grid max-w-lg gap-1 bg-background p-1 shadow-md">
			<output className="px-3 pt-2 pb-1 text-sm text-balance text-muted-foreground">
				{erasing
					? `Tippe auf Zeichnungen oder ziehe darüber, um sie zu löschen. ${panHint}`
					: !isColorVisible
						? "Bitte eine Farbe in den Einstellungen einblenden."
						: `${activeTool.hint} ${panHint}`}
			</output>
			<div className="grid grid-cols-5 gap-1 paper-buttons sm:flex [&>button]:h-11 [&>button]:max-sm:w-full [&>button]:sm:flex-1">
				{drawingTools.map(({ value, label, Icon }) => (
					<Button
						key={value}
						variant={tool === value ? "default" : "ghost"}
						size="icon-xl"
						aria-label={label}
						aria-pressed={tool === value}
						onClick={() => setMode({ mode: "drawing", tool: value })}
					>
						<Icon className="size-5" />
					</Button>
				))}
				{penWidths.map(({ value, label }) => {
					const selected = !erasing && penWidth === value;
					return (
						<Button
							key={value}
							variant={selected ? "default" : "ghost"}
							size="icon-xl"
							aria-label={`Strichstärke: ${label}`}
							aria-pressed={selected}
							onClick={() => {
								setPenWidth(value);
								draw();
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
					size="icon-xl"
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
						draw();
					}}
					description="Wähle eine Farbe zum Zeichnen aus."
				/>
				<Button
					variant="ghost"
					className="max-sm:col-span-2 max-sm:px-2 sm:px-4"
					onClick={() => setMode({ mode: "none" })}
				>
					Beenden
				</Button>
			</div>
		</MapDock>
	);
}
