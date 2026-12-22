// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	container: null as unknown as HTMLElement,
	handlers: {} as Record<string, (event: unknown) => void>,
	drawings: [] as unknown[],
	sources: {} as Record<string, GeoJSON.FeatureCollection>,
	features: [] as { x?: number; properties: { id: string } }[],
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
		getZoom: () => 16,
		panBy: state.panBy,
		on: (type: string, handler: (event: unknown) => void) => {
			state.handlers[type] = handler;
		},
		off: (type: string) => {
			delete state.handlers[type];
		},
		queryRenderedFeatures: ([[left], [right]]: [number, number][]) =>
			state.features.filter(({ x = left }) => x >= left && x <= right),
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
import { defaultFilter, useAppStore } from "../src/store/app-store";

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
	pointer("pointerdown", 0, 0);
	pointer("pointerup", 0, 0);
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
	act(() =>
		useAppStore.getState().setMode({ mode: "drawing", tool: "eraser" }),
	);
	const click = () => {
		pointer("pointerdown", 1, 1);
		pointer("pointerup", 1, 1);
	};
	click();
	state.features = [{ properties: { id: "optimistic-1" } }];
	click();
	expect(state.remove).not.toHaveBeenCalled();
	state.features = [{ properties: { id: "drawing-id" } }];
	click();
	expect(state.remove).toHaveBeenCalledExactlyOnceWith({ id: "drawing-id" });
});

it("erases every drawing the held pointer passes over, once each", () => {
	act(() =>
		useAppStore.getState().setMode({ mode: "drawing", tool: "eraser" }),
	);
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
	act(() =>
		useAppStore.getState().setMode({ mode: "drawing", tool: "eraser" }),
	);
	state.features = [{ properties: { id: "drawing-id" } }];
	pointer("pointerdown", 0, 0);
	pointer("pointerdown", 90, 0, { pointerId: 2 });
	pointer("pointermove", 50, 0);
	pointer("pointerup", 50, 0);
	expect(state.remove).not.toHaveBeenCalled();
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
