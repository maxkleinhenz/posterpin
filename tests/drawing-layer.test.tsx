// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { booleanPointInPolygon, kinks } from "@turf/turf";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	container: null as unknown as HTMLElement,
	handlers: {} as Record<string, (event: unknown) => void>,
	drawings: [] as unknown[],
	sources: {} as Record<string, GeoJSON.FeatureCollection>,
	features: [] as {
		x?: number;
		layer?: string;
		properties: { id: string };
	}[],
	add: vi.fn(),
	panBy: vi.fn(),
	remove: vi.fn(),
}));
vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({ data: state.drawings }),
}));
vi.mock("@/queries/drawings", () => ({
	drawingQueries: { list: () => ({}) },
	isSavedDrawingId: (id: string) => !id.startsWith("optimistic-"),
	useAddDrawingMutation: () => ({ mutate: state.add }),
	useRemoveDrawingMutation: () => ({ mutate: state.remove }),
}));
vi.mock("react-map-gl/maplibre", () => {
	const map = {
		getCanvas: () => state.container,
		getCanvasContainer: () => state.container,
		// One pixel is a thousandth of a degree.
		unproject: ([x, y]: [number, number]) => ({ lng: x / 1000, lat: y / 1000 }),
		project: ([lng, lat]: [number, number]) => ({
			x: lng * 1000,
			y: lat * 1000,
		}),
		getZoom: () => 16,
		panBy: state.panBy,
		on: (type: string, handler: (event: unknown) => void) => {
			state.handlers[type] = handler;
		},
		off: (type: string) => {
			delete state.handlers[type];
		},
		queryRenderedFeatures: (
			[[left], [right]]: [number, number][],
			{ layers }: { layers: string[] },
		) =>
			state.features.filter(
				({ x = left, layer = "drawings-line" }) =>
					x >= left && x <= right && layers.includes(layer),
			),
	};
	return {
		useMap: () => ({ current: map }),
		Source: ({ id, data }: { id: string; data: GeoJSON.FeatureCollection }) => {
			state.sources[id] = data;
			return null;
		},
		Layer: () => null,
	};
});

import type { Id } from "../convex/_generated/dataModel";
import { simplifyStroke } from "../src/lib/simplify-stroke";
import DrawingLayer from "../src/routes/campaigns/$campaignId/-components/drawing-layer";
import {
	defaultFilter,
	type DrawingTool,
	useAppStore,
} from "../src/store/app-store";

beforeEach(() => {
	vi.clearAllMocks();
	state.drawings = ["yellow", "red"].map((color) => ({
		_id: color,
		color,
		width: 10,
		points: [{ latitude: 51, longitude: 13 }],
	}));
	state.container = document.createElement("div");
	state.container.setPointerCapture = vi.fn();
	document.body.append(state.container);
	useAppStore.setState({
		mode: { mode: "drawing", tool: "pen" },
		pinFilter: defaultFilter,
		pinColor: "red",
		penWidth: 16,
	});
	render(<DrawingLayer campaignId={"campaign" as Id<"campaigns">} />);
});
afterEach(() => {
	cleanup();
	state.container.remove();
});

function pointer(
	type: string,
	x: number,
	y: number,
	{ button = 0, ...init }: { button?: number; [key: string]: unknown } = {},
) {
	const event = new MouseEvent(type, {
		clientX: x,
		clientY: y,
		bubbles: true,
		button,
	});
	Object.assign(event, { pointerId: 1, pointerType: "touch", ...init });
	act(() => void state.container.dispatchEvent(event));
}

function tap(x: number, y: number) {
	pointer("pointerdown", x, y);
	pointer("pointerup", x, y);
}
function pickTool(tool: DrawingTool) {
	act(() => useAppStore.getState().setMode({ mode: "drawing", tool }));
}

it("draws a bent line in the selected color and width", () => {
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	pointer("pointermove", 50, 50);
	pointer("pointerup", 50, 50);
	expect(state.add).toHaveBeenCalledOnce();
	expect(state.add.mock.calls[0][0]).toEqual({
		campaignId: "campaign",
		color: "red",
		width: 16,
		points: [
			{ longitude: 0, latitude: 0 },
			{ longitude: 0.05, latitude: 0 },
			{ longitude: 0.05, latitude: 0.05 },
		],
	});
});

it("places a single point for a tap, even a slightly shaky one", () => {
	pointer("pointerdown", 10, 10);
	pointer("pointermove", 12, 12);
	pointer("pointerup", 12, 12);
	expect(state.add.mock.calls[0][0].points).toEqual([
		{ longitude: 0.01, latitude: 0.01 },
	]);
});

it("discards the stroke when a second finger starts a map gesture", () => {
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	pointer("pointerdown", 90, 0, { pointerId: 2 });
	pointer("pointerup", 90, 0, { pointerId: 2 });
	pointer("pointerup", 50, 0);
	expect(state.add).not.toHaveBeenCalled();
});

it("keeps a stylus stroke when the palm touches the screen", () => {
	pointer("pointerdown", 0, 0, { pointerType: "pen" });
	pointer("pointerdown", 90, 0, { pointerId: 2 });
	pointer("pointermove", 50, 0, { pointerType: "pen" });
	pointer("pointerup", 50, 0, { pointerType: "pen" });
	expect(state.add.mock.calls[0][0].points).toHaveLength(2);
});

it("hides drawings whose color is filtered out and does not draw in it", () => {
	const shown = () =>
		state.sources["drawings-source"].features.map((f) => f.properties?.id);
	expect(shown()).toEqual(["yellow", "red"]);
	act(() =>
		useAppStore.setState({
			pinFilter: {
				...defaultFilter,
				colors: { ...defaultFilter.colors, yellow: false },
			},
			pinColor: "yellow",
		}),
	);
	expect(shown()).toEqual(["red"]);
	tap(0, 0);
	expect(state.add).not.toHaveBeenCalled();
});

it("pans instead of drawing with Space or the middle button", () => {
	const key = (type: string) => {
		const event = new KeyboardEvent(type, { code: "Space", cancelable: true });
		act(() => void window.dispatchEvent(event));
		return event;
	};
	const drag = (init = {}) => {
		pointer("pointerdown", 0, 0, init);
		pointer("pointermove", 30, 20, init);
		pointer("pointerup", 30, 20, init);
	};
	const matches = vi.spyOn(state.container, "matches").mockReturnValue(false);
	// Away from the map, Space still has to activate buttons.
	expect(key("keydown").defaultPrevented).toBe(false);
	matches.mockReturnValue(true);
	expect(key("keydown").defaultPrevented).toBe(true);
	expect(state.container.dataset.pan).toBe("ready");
	drag();
	expect(key("keyup").defaultPrevented).toBe(true);
	expect(state.container.dataset.pan).toBeUndefined();
	drag({ button: 1 });
	expect(state.panBy.mock.calls.map(([offset]) => offset)).toEqual([
		[-30, -20],
		[-30, -20],
	]);
	expect(state.add).not.toHaveBeenCalled();
	drag();
	expect(state.add).toHaveBeenCalledOnce();
});

it("stops the stroke and pans once Space is pressed while drawing", () => {
	const space = (type: string) =>
		act(
			() =>
				void window.dispatchEvent(new KeyboardEvent(type, { code: "Space" })),
		);
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	space("keydown");
	expect(state.add).toHaveBeenCalledOnce();
	expect(state.add.mock.calls[0][0].points).toHaveLength(2);
	pointer("pointermove", 50, 40);
	expect(state.panBy.mock.calls[0][0]).toEqual([0, -40]);
	pointer("pointerup", 50, 40);
	space("keyup");

	// Without any movement yet, no stray point is left behind.
	pointer("pointerdown", 0, 0);
	space("keydown");
	pointer("pointerup", 0, 0);
	space("keyup");
	expect(state.add).toHaveBeenCalledOnce();
});

it("draws a new stroke once Space is released with the button still down", () => {
	const space = (type: string) =>
		act(
			() =>
				void window.dispatchEvent(new KeyboardEvent(type, { code: "Space" })),
		);
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	space("keydown");
	pointer("pointermove", 100, 0);
	space("keyup");
	expect(state.container.dataset.pan).toBeUndefined();
	pointer("pointermove", 100, 50);
	pointer("pointerup", 100, 50);
	expect(state.panBy).toHaveBeenCalledOnce();
	expect(state.add.mock.calls.map(([drawing]) => drawing.points)).toEqual([
		[
			{ longitude: 0, latitude: 0 },
			{ longitude: 0.05, latitude: 0 },
		],
		[
			{ longitude: 0.1, latitude: 0 },
			{ longitude: 0.1, latitude: 0.05 },
		],
	]);

	// Letting go of Space just before the button leaves no stray point.
	pointer("pointerdown", 0, 0);
	space("keydown");
	pointer("pointermove", 50, 0);
	space("keyup");
	pointer("pointerup", 50, 0);
	expect(state.add).toHaveBeenCalledTimes(2);
});

it("erases saved drawings only", () => {
	pickTool("eraser");
	tap(1, 1);
	state.features = [{ properties: { id: "optimistic-1" } }];
	tap(1, 1);
	expect(state.remove).not.toHaveBeenCalled();
	state.features = [{ properties: { id: "drawing-id" } }];
	tap(1, 1);
	expect(state.remove).toHaveBeenCalledExactlyOnceWith({ id: "drawing-id" });
});

it("erases every drawing the held pointer passes over, once each", () => {
	pickTool("eraser");
	state.features = [0, 100, 200, 400].map((x) => ({
		x,
		properties: { id: `at-${x}` },
	}));
	pointer("pointermove", 100, 0);
	pointer("pointerdown", 0, 0);
	expect(state.remove).not.toHaveBeenCalled();
	// One big jump, as from a fast mouse, and back again.
	pointer("pointermove", 250, 0);
	pointer("pointermove", 0, 0);
	pointer("pointerup", 0, 0);
	expect(state.remove.mock.calls.map(([args]) => args.id)).toEqual([
		"at-0",
		"at-100",
		"at-200",
	]);
});

it("erases nothing when a second finger moves the map", () => {
	pickTool("eraser");
	state.features = [{ properties: { id: "drawing-id" } }];
	pointer("pointerdown", 0, 0);
	pointer("pointerdown", 90, 0, { pointerId: 2 });
	pointer("pointermove", 50, 0);
	pointer("pointerup", 50, 0);
	expect(state.remove).not.toHaveBeenCalled();
});

const drafted = () => state.sources["drawing-draft-source"].features;

it("draws a circle from its center to the pointer", () => {
	pickTool("circle");
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 0, 100);
	expect(drafted().map((f) => f.properties?.part)).toEqual(["area", "stroke"]);
	pointer("pointerup", 0, 100);
	expect(state.add).toHaveBeenCalledOnce();
	const { radius, ...circle } = state.add.mock.calls[0][0];
	expect(circle).toEqual({
		campaignId: "campaign",
		shape: "circle",
		color: "red",
		width: 16,
		points: [{ longitude: 0, latitude: 0 }],
	});
	// A tenth of a degree of latitude.
	expect(radius).toBeGreaterThan(11_000);
	expect(radius).toBeLessThan(11_200);
});

it("saves no circle for a tap, a return to the center or a second finger", () => {
	pickTool("circle");
	tap(10, 10);
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	pointer("pointermove", 1, 0);
	pointer("pointerup", 1, 0);
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	pointer("pointerdown", 90, 0, { pointerId: 2 });
	pointer("pointerup", 90, 0, { pointerId: 2 });
	pointer("pointerup", 50, 0);
	expect(state.add).not.toHaveBeenCalled();
	expect(drafted()).toEqual([]);
});

it("closes a polygon with a tap on its first corner", () => {
	pickTool("polygon");
	tap(0, 0);
	tap(100, 0);
	// Too few corners to close it yet.
	tap(100, 2);
	expect(state.add).not.toHaveBeenCalled();
	tap(100, 100);
	expect(drafted().map((f) => f.geometry.type)).toEqual([
		"LineString",
		"Point",
	]);
	tap(5, 5);
	expect(state.add.mock.calls.map(([drawing]) => drawing)).toEqual([
		{
			campaignId: "campaign",
			shape: "polygon",
			color: "red",
			width: 16,
			points: [
				{ longitude: 0, latitude: 0 },
				{ longitude: 0.1, latitude: 0 },
				{ longitude: 0.1, latitude: 0.1 },
			],
		},
	]);
	// The next tap starts a new one.
	tap(300, 300);
	expect(drafted().map((f) => f.geometry.type)).toEqual(["Point"]);
});

it("pulls polygon corners into place and closes with a double tap", () => {
	pickTool("polygon");
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	pointer("pointermove", 100, 0);
	pointer("pointerup", 100, 0);
	// Moving the map with two fingers leaves the corners alone.
	pointer("pointerdown", 200, 200);
	pointer("pointermove", 250, 250);
	pointer("pointerdown", 90, 0, { pointerId: 2 });
	pointer("pointerup", 90, 0, { pointerId: 2 });
	pointer("pointerup", 250, 250);
	tap(100, 100);
	tap(100, 100);
	expect(state.add.mock.calls.map(([drawing]) => drawing.points)).toEqual([
		[
			{ longitude: 0, latitude: 0 },
			{ longitude: 0.1, latitude: 0 },
			{ longitude: 0.1, latitude: 0.1 },
		],
	]);
});

it("applies a new color to the open polygon and drops it with the tool", () => {
	pickTool("polygon");
	tap(0, 0);
	tap(100, 0);
	const [before] = drafted();
	act(() => useAppStore.getState().setPinColor("blue"));
	pickTool("polygon");
	expect(drafted()).toHaveLength(2);
	expect(drafted()[0].properties?.color).not.toBe(before.properties?.color);
	pickTool("pen");
	expect(drafted()).toEqual([]);
	expect(state.add).not.toHaveBeenCalled();
});

it("shows saved shapes as areas and hides them with their color", () => {
	const point = { latitude: 51, longitude: 13 };
	state.drawings = [
		{
			_id: "circle",
			shape: "circle",
			color: "yellow",
			width: 5,
			points: [point],
			radius: 100,
		},
		{
			_id: "polygon",
			shape: "polygon",
			color: "blue",
			width: 5,
			points: [
				point,
				{ latitude: 52, longitude: 13 },
				{ ...point, longitude: 14 },
			],
		},
	];
	const show = (colors: Partial<typeof defaultFilter.colors>) => {
		act(() =>
			useAppStore.setState({
				pinFilter: {
					...defaultFilter,
					colors: { ...defaultFilter.colors, ...colors },
				},
			}),
		);
		return state.sources["drawings-source"].features.map((f) => [
			f.properties?.id,
			f.properties?.part,
		]);
	};
	expect(show({})).toEqual([
		["circle", "area"],
		["circle", "stroke"],
		["polygon", "area"],
		["polygon", "stroke"],
	]);
	expect(show({ yellow: false })).toEqual([
		["polygon", "area"],
		["polygon", "stroke"],
	]);
	expect(show({ yellow: false, blue: false })).toEqual([]);
});

function showPolygon(corners: [number, number][]) {
	state.drawings = [
		{
			_id: "polygon",
			shape: "polygon",
			color: "red",
			width: 5,
			points: corners.map(([longitude, latitude]) => ({ longitude, latitude })),
		},
	];
	// New colors make the layer read the drawings again.
	const colors = { ...defaultFilter.colors };
	act(() => useAppStore.setState({ pinFilter: { ...defaultFilter, colors } }));
	const areas = state.sources["drawings-source"].features.filter(
		(f) => f.properties?.part === "area",
	) as GeoJSON.Feature<GeoJSON.Polygon>[];
	return {
		areas,
		isFilled: (point: [number, number]) =>
			areas.some((area) => booleanPointInPolygon(point, area)),
	};
}

it("fills only the inside of a polygon that crosses itself", () => {
	// Traced from a real drawing whose fill leaked out at the top right.
	const { areas, isFilled } = showPolygon([
		[0.255, -0.295],
		[0.313, -0.202],
		[0.218, -0.168],
		[0.152, -0.236],
		[0.272, -0.368],
		[0.538, -0.333],
		[0.538, -0.092],
		[0.038, -0.18],
		[0.361, -0.03],
		[0.519, -0.287],
	]);
	expect(isFilled([0.45, -0.075])).toBe(false);
	expect(isFilled([0.4, -0.2])).toBe(false);
	expect(isFilled([0.3, -0.1])).toBe(true);
	expect(isFilled([0.5, -0.2])).toBe(true);
	expect(isFilled([0.23, -0.23])).toBe(true);
	// MapLibre can only be trusted with parts that do not cross themselves.
	expect(areas).toHaveLength(2);
	for (const area of areas) expect(kinks(area).features).toEqual([]);
});

it("still shows a polygon with two corners in the same place", () => {
	const { isFilled } = showPolygon([
		[0, 0],
		[2, 0],
		[1, 1],
		[2, 2],
		[0, 2],
		[1, 1],
	]);
	expect(isFilled([1, 0.5])).toBe(true);
});

it("does not draw shapes in a hidden color", () => {
	for (const tool of ["circle", "polygon"] as const) {
		pickTool(tool);
		act(() =>
			useAppStore.setState({
				pinFilter: {
					...defaultFilter,
					colors: { ...defaultFilter.colors, red: false },
				},
			}),
		);
		pointer("pointerdown", 0, 0);
		pointer("pointermove", 50, 0);
		pointer("pointerup", 50, 0);
		expect(drafted()).toEqual([]);
	}
	expect(state.add).not.toHaveBeenCalled();
});

it("erases an area by a tap inside, but not by dragging across it", () => {
	pickTool("eraser");
	state.features = [{ layer: "drawings-fill", properties: { id: "area" } }];
	pointer("pointerdown", 0, 0);
	pointer("pointermove", 50, 0);
	pointer("pointerup", 50, 0);
	expect(state.remove).not.toHaveBeenCalled();
	tap(0, 0);
	expect(state.remove).toHaveBeenCalledExactlyOnceWith({ id: "area" });
});

it("drops redundant points and respects the point limit", () => {
	const straight = Array.from({ length: 50 }, (_, i) => ({
		longitude: i / 1000,
		latitude: 0,
	}));
	expect(simplifyStroke(straight, 16)).toEqual([straight[0], straight[49]]);
	const zigzag = Array.from({ length: 5000 }, (_, i) => ({
		longitude: i / 1000,
		latitude: (i % 2) / 1000,
	}));
	expect(simplifyStroke(zigzag, 16).length).toBeLessThanOrEqual(2000);
});
