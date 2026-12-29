import { create } from "zustand";

import { colors, type PinColor } from "@/colors";

import type { Id } from "../../convex/_generated/dataModel";
import type { PenWidth } from "../../shared/drawings";

export type DrawingTool = "pen" | "circle" | "polygon" | "eraser";

export type Mode =
	| {
			mode: "menu";
	  }
	| {
			mode: "focused-pin";
			focusedPin: FocusedPin;
			// Set while the pin is being repositioned. Living inside the mode, an
			// unsaved position is dropped as soon as the pin loses focus.
			reposition?: Reposition;
	  }
	| {
			mode: "planning";
	  }
	| {
			mode: "drawing";
			tool: DrawingTool;
	  }
	| {
			mode: "none";
	  };

export type PinFilter = {
	hung: boolean;
	tookDown: boolean;
	planned: boolean;
	colors: Record<PinColor, boolean>;
};

export type FocusedPin = {
	id: Id<"pins">;
};

export type Reposition = {
	// Null until the user has picked a new spot on the map.
	position: { latitude: number; longitude: number } | null;
};

const allColors = Object.fromEntries(
	Object.keys(colors).map((color) => [color, true]),
) as Record<PinColor, boolean>;

export const defaultFilter = {
	hung: true,
	tookDown: true,
	planned: true,
	colors: allColors,
} as const satisfies PinFilter;

export const defaultAuracyVisiblity = false;

interface AppState {
	mode: Mode;
	setMode: (mode: Mode) => void;
	pinFilter: PinFilter;
	setPinFilter: (filter: PinFilter) => void;
	isAuracyVisible: boolean;
	setIsAuracyVisible: (visible: boolean) => void;
	pinColor: PinColor;
	setPinColor: (color: PinColor) => void;
	penWidth: PenWidth;
	setPenWidth: (width: PenWidth) => void;
}

export const useAppStore = create<AppState>((set) => ({
	mode: { mode: "none" },
	setMode: (mode) =>
		set((state) => ({
			mode,
			...(mode.mode === "planning"
				? {
						pinFilter: {
							...state.pinFilter,
							planned: true,
							colors: { ...state.pinFilter.colors, [state.pinColor]: true },
						},
					}
				: mode.mode === "drawing" && mode.tool !== "eraser"
					? {
							pinFilter: {
								...state.pinFilter,
								colors: { ...state.pinFilter.colors, [state.pinColor]: true },
							},
						}
					: {}),
		})),
	pinFilter: { ...defaultFilter },
	setPinFilter: (filter) =>
		set((state) => {
			// If the currently selected color is disabled in the new filter, switch to the first enabled color
			const updates: Partial<AppState> = { pinFilter: filter };
			if (!filter.colors[state.pinColor]) {
				const firstEnabled = (Object.keys(filter.colors) as PinColor[]).find(
					(c) => filter.colors[c],
				);
				if (firstEnabled) updates.pinColor = firstEnabled;
			}
			return updates;
		}),
	isAuracyVisible: defaultAuracyVisiblity,
	setIsAuracyVisible: (visible) => set(() => ({ isAuracyVisible: visible })),
	pinColor: "yellow",
	setPinColor: (color) => set(() => ({ pinColor: color })),
	penWidth: 10,
	setPenWidth: (width) => set(() => ({ penWidth: width })),
}));
