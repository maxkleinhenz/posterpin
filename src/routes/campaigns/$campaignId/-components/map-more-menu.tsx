import { Ellipsis, Pencil, SlidersHorizontal } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useRef, useState, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { PinMarkerPlanned } from "@/icons";
import { useAppStore } from "@/store/app-store";

import { useSettingsChanged } from "./pin-settings";

const itemClass =
	"w-full justify-start gap-3 px-3 font-bold h-11 data-highlighted:ring-2 data-highlighted:ring-ring/50";

// On phones, everything that is not needed for hanging and taking down posters.
export default function MapMoreMenu({
	triggerRef,
	onOpenSettings,
}: {
	triggerRef: RefObject<HTMLButtonElement | null>;
	onOpenSettings: () => void;
}) {
	const mode = useAppStore((state) => state.mode.mode);
	const setMode = useAppStore((state) => state.setMode);
	const settingsChanged = useSettingsChanged();
	const [open, setOpen] = useState(false);
	const openingSettings = useRef(false);
	const planning = mode === "planning";
	const drawing = mode === "drawing";

	return (
		<DropdownMenu.Root open={open} onOpenChange={setOpen}>
			{open && <Backdrop onTap={() => setOpen(false)} />}
			<DropdownMenu.Trigger asChild>
				<Button
					ref={triggerRef}
					size="icon-xl"
					variant={settingsChanged ? "default" : "ghost"}
				>
					<Ellipsis className="size-5" />
					<span className="sr-only">
						{settingsChanged ? "Mehr, Einstellungen geändert" : "Mehr"}
					</span>
				</Button>
			</DropdownMenu.Trigger>
			{/* Not in a portal, where the campaign's color would be missing. */}
			<DropdownMenu.Content
				side="left"
				align="start"
				alignOffset={-4}
				sideOffset={12}
				className="z-50 grid min-w-44 origin-(--radix-dropdown-menu-content-transform-origin) gap-1 bg-background p-1 shadow-md outline-hidden paper-buttons data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
				onPointerDownOutside={(e) => e.preventDefault()}
				onCloseAutoFocus={(e) => {
					// Focus leaving the settings would close them again.
					if (openingSettings.current) e.preventDefault();
					openingSettings.current = false;
				}}
			>
				<DropdownMenu.Item
					asChild
					onSelect={() => {
						openingSettings.current = true;
						onOpenSettings();
					}}
				>
					<Button
						variant={settingsChanged ? "default" : "ghost"}
						className={itemClass}
					>
						<SlidersHorizontal className="size-5" /> Einstellungen
					</Button>
				</DropdownMenu.Item>
				<DropdownMenu.CheckboxItem
					asChild
					checked={planning}
					onSelect={() => setMode({ mode: planning ? "none" : "planning" })}
				>
					<Button
						variant={planning ? "default" : "ghost"}
						className={itemClass}
					>
						<PinMarkerPlanned className="size-5" /> Planen
					</Button>
				</DropdownMenu.CheckboxItem>
				<DropdownMenu.CheckboxItem
					asChild
					checked={drawing}
					onSelect={() =>
						setMode(
							drawing ? { mode: "none" } : { mode: "drawing", tool: "pen" },
						)
					}
				>
					<Button variant={drawing ? "default" : "ghost"} className={itemClass}>
						<Pencil className="size-5" /> Zeichnen
					</Button>
				</DropdownMenu.CheckboxItem>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	);
}

// Takes the whole tap that closes the menu. Closing on the press instead would
// let its click reach the map and plan a poster there.
function Backdrop({ onTap }: { onTap: () => void }) {
	// The menu opens on the press, so the click of that same tap ends up here.
	const pressed = useRef(false);
	return (
		<div
			aria-hidden
			data-slot="map-more-backdrop"
			className="pointer-events-auto fixed inset-0 z-40"
			onPointerDown={() => {
				pressed.current = true;
			}}
			onClick={() => {
				if (pressed.current) onTap();
			}}
		/>
	);
}
