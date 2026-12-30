// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { ComponentType, PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	props: {} as Record<string, unknown>,
	location: {} as Record<string, unknown>,
	pending: 0,
	pins: [{ _id: "moving-pin", color: "red", latitude: 51, longitude: 13 }],
	add: vi.fn(),
	map: {
		flyTo: vi.fn(),
		getZoom: () => 18,
		getContainer: () => ({ clientHeight: 800 }),
	},
	campaign: {
		_id: "campaign-id",
		_creationTime: 1,
		name: "Test",
		latitude: 51,
		longitude: 13,
	},
}));
vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({ data: state.pins }),
	useSuspenseQuery: () => ({ data: state.campaign }),
	useIsMutating: () => state.pending,
}));
vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: unknown) => ({
		options,
		useParams: () => ({ campaignId: "campaign-id" }),
	}),
	ClientOnly: ({ children }: PropsWithChildren) => children,
	useNavigate: () => vi.fn(),
	notFound: () => new Error("Not found"),
}));
vi.mock("@/queries/pins", () => ({
	pinQueries: {
		list: (campaignId: string) => ({ queryKey: ["pins", campaignId] }),
	},
	useAddPlannedPinMutation: () => ({ mutate: state.add, isPending: false }),
}));
vi.mock("@/env", () => ({ env: { VITE_MAPTILER_KEY: "test" } }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@uidotdev/usehooks", () => ({ useMediaQuery: () => false }));
vi.mock("@/lib/use-geolocation", () => ({
	useGeolocation: () => ({
		latitude: null,
		longitude: null,
		timestamp: null,
		error: null,
	}),
	hasFreshLocation: () => false,
}));
vi.mock("react-map-gl/maplibre", () => ({
	default: (props: PropsWithChildren) => {
		state.props = props as Record<string, unknown>;
		return props.children;
	},
	MapProvider: ({ children }: PropsWithChildren) => children,
	Marker: ({ children }: PropsWithChildren) => children,
	useMap: () => ({}),
}));
vi.mock("../src/routes/campaigns/$campaignId/-components/pin-layer", () => ({
	default: () => null,
	hungClusterLayer: { id: "hung-cluster" },
	tookDownClusterLayer: { id: "down-cluster" },
	plannedClusterLayer: { id: "planned-cluster" },
	pinsUnclusteredPointLayer: { id: "hung" },
	pinsTookDownLayer: { id: "down" },
	pinsPlannedLayer: { id: "planned" },
	hungSourceId: "hung-source",
	tookDownSourceId: "down-source",
	plannedSourceId: "planned-source",
}));
vi.mock(
	"../src/routes/campaigns/$campaignId/-components/drawing-layer",
	() => ({ default: () => null }),
);
vi.mock("../src/routes/campaigns/$campaignId/-components/map-control", () => ({
	default: ({ geolocation }: { geolocation: Record<string, unknown> }) => {
		state.location = geolocation;
		return null;
	},
}));
vi.mock(
	"../src/routes/campaigns/$campaignId/-components/map-accuracy-cricle",
	() => ({ default: () => null }),
);
vi.mock(
	"../src/routes/campaigns/$campaignId/-components/edit-campaign",
	() => ({ default: () => null }),
);
vi.mock("../src/routes/campaigns/$campaignId/-components/menu-sheet", () => ({
	default: () => null,
}));
vi.mock("../src/routes/campaigns/$campaignId/-components/pin-control", () => ({
	default: () => null,
}));
vi.mock(
	"../src/routes/campaigns/$campaignId/-components/pin-details-sheet",
	() => ({ default: () => null }),
);

import type { Id } from "../convex/_generated/dataModel";
import { colors } from "../src/colors";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { mapCursors } from "../src/lib/map-cursors";
import { MapSheetLayout } from "../src/routes/campaigns/$campaignId/-components/map-sheet-layout";
import PinSettingsPopup from "../src/routes/campaigns/$campaignId/-components/pin-settings";
import { Route } from "../src/routes/campaigns/$campaignId/index";
import { defaultFilter, useAppStore } from "../src/store/app-store";
import { useMapSettings } from "../src/store/map-settings";

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	vi.clearAllMocks();
	state.pending = 0;
	useMapSettings.getState().setMapStyle("streets");
	useAppStore.setState({
		mode: { mode: "none" },
		pinFilter: defaultFilter,
		pinColor: "yellow",
	});
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});
function show() {
	const Component = Route.options.component as ComponentType;
	render(
		<TooltipProvider>
			<Component />
		</TooltipProvider>,
	);
}

it("switches the map from settings, saves the selection, and resets to streets", () => {
	show();
	render(
		<TooltipProvider>
			<MapSheetLayout>
				<PinSettingsPopup />
			</MapSheetLayout>
		</TooltipProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Einstellungen" }));
	expect(screen.queryByRole("combobox")).toBeNull();
	expect(screen.getAllByRole("radio").length).toBe(4);
	for (const [style, label] of [
		["dataviz-v4-light", "Hell"],
		["dataviz-v4-dark", "Dunkel"],
		["hybrid-v4", "Satellit"],
		["streets", "Standard"],
	]) {
		const card = screen.getByRole("radio", { name: label }) as HTMLInputElement;
		fireEvent.click(card);
		expect(card.checked).toBe(true);
		expect(
			card.closest("label")?.querySelector("img")?.getAttribute("src"),
		).toContain(`/maps/${style}/256/`);
		expect(state.props.mapStyle).toBe(
			`https://api.maptiler.com/maps/${style}/style.json?key=test`,
		);
		expect(localStorage.getItem("posterpin-map-style")).toBe(style);
	}
	fireEvent.click(screen.getByRole("radio", { name: "Dunkel" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Einstellungen zurücksetzen" }),
	);
	expect(state.props.mapStyle).toBe(
		"https://api.maptiler.com/maps/streets/style.json?key=test",
	);
	expect(localStorage.getItem("posterpin-map-style")).toBe("streets");
});
function event(type: string, withPin = true) {
	return {
		type,
		target: state.map,
		lngLat: { lat: 52, lng: 14 },
		features: withPin
			? [
					{
						layer: { id: "planned" },
						properties: { id: "pin-id" },
						geometry: { coordinates: [13, 51] },
					},
				]
			: [],
	};
}
function fire(name: string, value: ReturnType<typeof event>) {
	act(() => {
		(state.props[name] as (value: ReturnType<typeof event>) => void)(value);
	});
}

it("uses campaign coordinates only for the initial map center, leaving GPS unavailable", () => {
	show();
	expect(state.props.initialViewState).toMatchObject({
		latitude: 51,
		longitude: 13,
	});
	expect(state.location.latitude).toBeNull();
	expect(state.location.longitude).toBeNull();
	expect(state.props.keyboard).toBe(true);
});

it("updates the cursor for mode changes and hover", () => {
	show();
	expect(state.props.cursor).toBe("grab");
	act(() => useAppStore.getState().setMode({ mode: "planning" }));
	expect(state.props.cursor).toBe(mapCursors.planning);
	fire("onMouseEnter", event("mouseenter"));
	expect(state.props.cursor).toBe("pointer");
	act(() => useAppStore.getState().setMode({ mode: "none" }));
	act(() => useAppStore.getState().setMode({ mode: "planning" }));
	expect(state.props.cursor).toBe(mapCursors.planning);
});

it("has a cursor of its own for every mode", () => {
	const cursors = Object.values(mapCursors);
	expect(new Set(cursors).size).toBe(cursors.length);
	for (const cursor of cursors) expect(cursor).toMatch(/^url\(.+, crosshair$/);
});

it("leaves pins alone while drawing", () => {
	useAppStore.getState().setMode({ mode: "drawing", tool: "pen" });
	show();
	expect(state.props.cursor).toBe(mapCursors.pen);
	expect(state.props.doubleClickZoom).toBe(false);
	fire("onMouseEnter", event("mouseenter"));
	expect(state.props.cursor).toBe(mapCursors.pen);
	fire("onClick", event("click"));
	expect(useAppStore.getState().mode).toEqual({ mode: "drawing", tool: "pen" });
	expect(state.add).not.toHaveBeenCalled();
	act(() =>
		useAppStore.getState().setMode({ mode: "drawing", tool: "eraser" }),
	);
	expect(state.props.cursor).toBe(mapCursors.eraser);
});

it("does not create invisible planned pins after filters change", () => {
	useAppStore.getState().setMode({ mode: "planning" });
	useAppStore.getState().setPinFilter({ ...defaultFilter, planned: false });
	show();
	fire("onClick", event("click", false));
	expect(state.add).not.toHaveBeenCalled();
});

it("does not create another pin while creation is pending", () => {
	useAppStore.getState().setMode({ mode: "planning" });
	state.pending = 1;
	show();
	fire("onClick", event("click", false));
	expect(state.add).not.toHaveBeenCalled();
});

it("returns not found before requesting pins for an invalid or missing campaign", async () => {
	const ensureQueryData = vi.fn().mockResolvedValue(null);
	const loader = Route.options.loader;
	if (typeof loader !== "function") throw new Error("Missing route loader");
	await expect(
		Reflect.apply(loader, undefined, [
			{
				params: { campaignId: "invalid" },
				context: { queryClient: { ensureQueryData } },
			},
		]),
	).rejects.toThrow("Not found");
	expect(ensureQueryData).toHaveBeenCalledTimes(1);
});

it("picks a new position by clicking without saving it, even on another pin", () => {
	useAppStore.getState().setMode({
		mode: "focused-pin",
		focusedPin: { id: "moving-pin" as Id<"pins"> },
		reposition: { position: null },
	});
	show();
	expect(state.props.cursor).toBe(mapCursors.reposition);
	// The pin is marked right away, before a new spot is picked.
	expect(screen.getByText("Aktuelle Position")).toBeDefined();
	expect(screen.queryByText("Ausgewähltes Plakat")).toBeNull();
	expect(screen.queryByLabelText("Neue Position")).toBeNull();
	fire("onClick", event("click"));
	expect(useAppStore.getState().mode).toEqual({
		mode: "focused-pin",
		focusedPin: { id: "moving-pin" },
		reposition: { position: { latitude: 52, longitude: 14 } },
	});
	expect(state.map.flyTo).not.toHaveBeenCalled();
	expect(screen.getByLabelText("Neue Position").getAttribute("fill")).toBe(
		colors.red.rgb,
	);
});

it("opens planned pin details on click and offers no way to drag the pin", () => {
	show();
	for (const handler of ["onMouseDown", "onTouchStart"])
		expect(state.props[handler]).toBeUndefined();
	fire("onClick", event("click"));
	expect(useAppStore.getState().mode).toEqual({
		mode: "focused-pin",
		focusedPin: { id: "pin-id" },
	});
});

it("rings the selected pin, but not as one being moved", () => {
	useAppStore.getState().setMode({
		mode: "focused-pin",
		focusedPin: { id: "moving-pin" as Id<"pins"> },
	});
	show();
	expect(screen.getByText("Ausgewähltes Plakat")).toBeDefined();
	expect(screen.queryByText("Aktuelle Position")).toBeNull();
	act(() => useAppStore.getState().setMode({ mode: "none" }));
	expect(screen.queryByText("Ausgewähltes Plakat")).toBeNull();
});

it("does not ring the new position while the save is being confirmed", () => {
	useAppStore.getState().setMode({
		mode: "focused-pin",
		focusedPin: { id: "moving-pin" as Id<"pins"> },
		// Where the optimistic update has already put the pin.
		reposition: { position: { latitude: 51, longitude: 13 } },
	});
	show();
	expect(screen.queryByText("Aktuelle Position")).toBeNull();
	expect(screen.getByLabelText("Neue Position")).toBeDefined();
});
