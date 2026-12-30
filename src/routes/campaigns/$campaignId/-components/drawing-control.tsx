import { useMediaQuery } from "@uidotdev/usehooks";
import { Circle, Eraser, Pencil, Pentagon } from "lucide-react";
import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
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
			{/* Tool, color and width are chosen independently, so each is a group of
			    its own. On phones they take two rows. */}
			<div className="flex gap-1 max-sm:flex-col">
				<div className="flex grow-5 gap-1">
					<Group label="Werkzeug" className="grow-4">
						{drawingTools.map(({ value, label, Icon }) => (
							<ToolButton
								key={value}
								label={label}
								selected={tool === value}
								onClick={() => setMode({ mode: "drawing", tool: value })}
							>
								<Icon className="size-5" />
							</ToolButton>
						))}
						<ToolButton
							label="Radierer"
							selected={erasing}
							onClick={() =>
								setMode({ mode: "drawing", tool: erasing ? "pen" : "eraser" })
							}
						>
							<Eraser className="size-5" />
						</ToolButton>
					</Group>
					<GroupSeparator />
					<Group label="Farbe" className="grow">
						<PinColorPopover
							selectedColor={pinColor}
							onSelectColor={(color) => {
								setPinColor(color);
								draw();
							}}
							description="Wähle eine Farbe zum Zeichnen aus."
						/>
					</Group>
				</div>
				<GroupSeparator className="max-sm:hidden" />
				<div className="flex grow-5 gap-1">
					<Group label="Strichstärke" className="grow-3">
						{penWidths.map(({ value, label }) => (
							<ToolButton
								key={value}
								label={`Strichstärke: ${label}`}
								selected={!erasing && penWidth === value}
								onClick={() => {
									setPenWidth(value);
									draw();
								}}
							>
								<span
									className="w-5 rounded-full bg-current"
									style={{ height: value }}
								/>
							</ToolButton>
						))}
					</Group>
					<GroupSeparator />
					<div className="flex grow-2 paper-buttons [&>button]:flex-1">
						<Button variant="ghost" onClick={() => setMode({ mode: "none" })}>
							Beenden
						</Button>
					</div>
				</div>
			</div>
		</MapDock>
	);
}

function Group({
	label,
	className,
	children,
}: {
	label: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<fieldset
			aria-label={label}
			className={cn(
				"flex min-w-0 gap-1 paper-buttons [&>button]:flex-1",
				className,
			)}
		>
			{children}
		</fieldset>
	);
}

function GroupSeparator({ className }: { className?: string }) {
	return (
		<Separator
			orientation="vertical"
			className={cn("my-2 h-auto! self-stretch", className)}
		/>
	);
}

function ToolButton({
	label,
	selected,
	onClick,
	children,
}: {
	label: string;
	selected: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					variant={selected ? "default" : "ghost"}
					size="icon-xl"
					aria-label={label}
					aria-pressed={selected}
					onClick={onClick}
				>
					{children}
				</Button>
			</TooltipTrigger>
			{/* Above, it would cover the hint. */}
			<TooltipContent className="px-2 py-1 text-xs" side="bottom">
				{label}
			</TooltipContent>
		</Tooltip>
	);
}
