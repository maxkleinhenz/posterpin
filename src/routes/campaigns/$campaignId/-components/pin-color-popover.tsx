import { Check, Palette, X } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { colors, type PinColor } from "@/colors";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverDescription,
	PopoverHeader,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

export default function PinColorPopover({
	selectedColor,
	onSelectColor,
	description = "Wähle eine Farbe für dein Plakat aus.",
	className,
	disabled,
	modal,
}: {
	selectedColor: PinColor;
	onSelectColor: (color: PinColor) => void;
	description?: string;
	className?: string;
	disabled?: boolean;
	// Keeps the tap that closes the popover from reaching the map.
	modal?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const { pinFilter } = useAppStore(
		useShallow((state) => ({
			pinFilter: state.pinFilter,
		})),
	);

	return (
		<Popover open={open} onOpenChange={setOpen} modal={modal}>
			<Tooltip>
				<TooltipTrigger
					asChild
					// The popover hands the focus back when it closes, which is no
					// reason to explain the button. Moving there by keyboard is.
					onFocus={(e) => {
						if (!e.currentTarget.matches(":focus-visible")) e.preventDefault();
					}}
				>
					<PopoverTrigger asChild>
						<Button
							size="icon-xl"
							className={cn(
								colors[selectedColor].bg,
								colors[selectedColor].text,
								className,
							)}
							disabled={disabled}
							aria-label={`Farbe wählen: ${colors[selectedColor].label}`}
						>
							<Palette className="size-5" />
						</Button>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent className="px-2 py-1 text-xs" side="bottom">
					Farbe wählen
				</TooltipContent>
			</Tooltip>
			<PopoverContent>
				<PopoverHeader>
					<PopoverTitle>Farbwahl</PopoverTitle>
					<PopoverDescription>{description}</PopoverDescription>
				</PopoverHeader>
				<div className="flex flex-wrap gap-2 py-2">
					{Object.entries(pinFilter.colors).map(([color, value]) => (
						<ColorButton
							key={color}
							color={color as PinColor}
							selected={color === selectedColor}
							onSelectColor={(color) => {
								onSelectColor(color);
								setOpen(false);
							}}
							disabled={!value}
						/>
					))}
				</div>
			</PopoverContent>
		</Popover>
	);
}

function ColorButton({
	color,
	selected,
	disabled,
	onSelectColor,
}: {
	color: PinColor;
	selected: boolean;
	disabled?: boolean;
	onSelectColor: (color: PinColor) => void;
}) {
	return (
		<Button
			className={cn(
				"size-10 rounded-full",
				colors[color].bg,
				colors[color].text,
			)}
			onClick={() => onSelectColor(color)}
			disabled={disabled}
			aria-label={colors[color].label}
			aria-pressed={selected}
		>
			{selected && <Check aria-hidden className="size-5 stroke-3" />}
			{disabled && <X aria-hidden className="size-5 stroke-3" />}
		</Button>
	);
}
