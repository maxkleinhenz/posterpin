import { useMediaQuery } from "@uidotdev/usehooks";
import { Circle, Eraser, Pencil, Pentagon, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/button";
import { type DrawingTool, useAppStore } from "@/store/app-store";

import { penWidths } from "../../../../../shared/drawings";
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
		<div className="absolute bottom-10 inset-x-0 flex pl-2 pr-16 sm:px-16 flex-col items-center gap-2 pointer-events-none *:pointer-events-auto">
			<output className="bg-blue-600 text-white text-center text-sm px-4 py-2 rounded-md shadow-md">
				{erasing
					? `Tippe auf Zeichnungen oder ziehe darüber, um sie zu löschen. ${panHint}`
					: !isColorVisible
						? "Bitte eine Farbe in den Einstellungen einblenden."
						: `${activeTool.hint} ${panHint}`}
			</output>
			<div className="flex flex-wrap items-center justify-center gap-1 p-1 bg-background rounded-md shadow-md">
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
					wheelClassName="size-6"
				/>
				<Button
					variant="ghost"
					className="h-11 border-l rounded-l-none max-sm:px-3"
					onClick={() => setMode({ mode: "none" })}
				>
					<X className="size-5 sm:hidden" />
					<span className="max-sm:sr-only">Beenden</span>
				</Button>
			</div>
		</div>
	);
}
