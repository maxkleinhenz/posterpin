// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { UseGeolocationResult } from "../src/lib/use-geolocation";

const map = vi.hoisted(() => ({
	getBearing: () => 0,
	on: vi.fn(),
	off: vi.fn(),
	flyTo: vi.fn(),
	easeTo: vi.fn(),
}));
vi.mock("react-map-gl/maplibre", () => ({ useMap: () => ({ current: map }) }));
vi.mock("../src/routes/campaigns/$campaignId/-components/pin-settings", () => ({
	default: () => null,
}));
import { TooltipProvider } from "../src/components/ui/tooltip";
import MapControls from "../src/routes/campaigns/$campaignId/-components/map-control";
import { useAppStore } from "../src/store/app-store";

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function location(): UseGeolocationResult {
	return {
		latitude: 51,
		longitude: 13,
		timestamp: Date.now(),
		error: null,
		accuracy: 10,
		altitude: null,
		altitudeAccuracy: null,
		heading: null,
		speed: null,
		loading: false,
		supported: true,
		isWatching: true,
		startWatching: vi.fn(),
		stopWatching: vi.fn(),
		refreshLocation: vi.fn(),
	};
}

function view(data: UseGeolocationResult) {
	return (
		<TooltipProvider>
			<MapControls geolocation={data} />
		</TooltipProvider>
	);
}

it("only follows changes in position, not unrelated renders or refreshed timestamps", () => {
	const data = location();
	const { rerender } = render(view(data));
	fireEvent.click(screen.getByRole("button", { name: "Zentriere Karte" }));
	map.easeTo.mockClear();
	rerender(view({ ...data }));
	rerender(view({ ...data, timestamp: Date.now() }));
	expect(map.easeTo).not.toHaveBeenCalled();
	rerender(view({ ...data, latitude: 52 }));
	expect(map.easeTo).toHaveBeenCalledExactlyOnceWith({
		center: { lng: 13, lat: 52 },
		padding: { top: 0, bottom: 0, left: 0, right: 0 },
		animate: true,
	});
});

it("leaves the map on the campaign when the first location arrives", () => {
	const data = location();
	const { rerender } = render(
		view({ ...data, latitude: null, longitude: null, loading: true }),
	);
	rerender(view(data));
	expect(map.flyTo).not.toHaveBeenCalled();
	expect(map.easeTo).not.toHaveBeenCalled();
});

it("moves to the location once it arrives after asking for it", () => {
	const data = location();
	const { rerender } = render(
		view({ ...data, latitude: null, longitude: null }),
	);
	fireEvent.click(
		screen.getByRole("button", { name: "Standort erneut ermitteln" }),
	);
	rerender(view(data));
	expect(map.easeTo).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ center: { lng: 13, lat: 51 } }),
	);
});

it.each(["Hineinzoomen", "Herauszoomen"])(
	"names the zoom button and its tooltip %s",
	async (name) => {
		render(view(location()));
		fireEvent.focus(screen.getByRole("button", { name }));
		expect((await screen.findByRole("tooltip")).textContent).toBe(name);
	},
);

it("provides a location retry after expiry or an acquisition error", () => {
	const data = { ...location(), timestamp: Date.now() - 30_000 };
	const { rerender } = render(view(data));
	fireEvent.click(
		screen.getByRole("button", { name: "Standort erneut ermitteln" }),
	);
	expect(data.refreshLocation).toHaveBeenCalledOnce();
	rerender(
		view({
			...data,
			error: { code: 3, message: "Timeout" } as GeolocationPositionError,
		}),
	);
	fireEvent.click(
		screen.getByRole("button", { name: "Standort erneut ermitteln" }),
	);
	expect(data.refreshLocation).toHaveBeenCalledTimes(2);
});

it("announces acquisition and prevents duplicate retries while it is pending", () => {
	const data = {
		...location(),
		latitude: null,
		longitude: null,
		loading: true,
	};
	render(view(data));
	const button = screen.getByRole("button", {
		name: "Standort wird ermittelt…",
	});
	expect(button.hasAttribute("disabled")).toBe(true);
	fireEvent.click(button);
	expect(data.refreshLocation).not.toHaveBeenCalled();
});

it("toggles planning and drawing from the toolbar, one at a time", () => {
	render(view(location()));
	const planning = screen.getByRole("button", { name: "Planen" });
	const drawing = screen.getByRole("button", { name: "Zeichnen" });
	const pressed = () =>
		[planning, drawing].map((button) => button.getAttribute("aria-pressed"));
	expect(pressed()).toEqual(["false", "false"]);

	fireEvent.click(planning);
	expect(useAppStore.getState().mode).toEqual({ mode: "planning" });
	expect(pressed()).toEqual(["true", "false"]);

	fireEvent.click(drawing);
	expect(useAppStore.getState().mode.mode).toBe("drawing");
	expect(pressed()).toEqual(["false", "true"]);

	fireEvent.click(planning);
	fireEvent.click(planning);
	expect(useAppStore.getState().mode).toEqual({ mode: "none" });
	expect(pressed()).toEqual(["false", "false"]);
});
