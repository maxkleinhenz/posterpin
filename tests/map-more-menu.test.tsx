// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { UseGeolocationResult } from "../src/lib/use-geolocation";

vi.mock("@uidotdev/usehooks", () => ({ useMediaQuery: () => true }));
vi.mock("@/env", () => ({ env: { VITE_MAPTILER_KEY: "test" } }));
vi.mock("react-map-gl/maplibre", () => ({ useMap: () => ({}) }));

import { TooltipProvider } from "../src/components/ui/tooltip";
import MapControls from "../src/routes/campaigns/$campaignId/-components/map-control";
import { MapSheetLayout } from "../src/routes/campaigns/$campaignId/-components/map-sheet-layout";
import { useAppStore } from "../src/store/app-store";

beforeEach(() => {
	vi.stubGlobal("matchMedia", () => ({
		matches: true,
		addEventListener() {},
		removeEventListener() {},
	}));
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	Element.prototype.scrollIntoView ??= () => {};
	useAppStore.setState(useAppStore.getInitialState(), true);
	render(
		<TooltipProvider>
			<MapSheetLayout>
				<MapControls
					geolocation={
						{ supported: true, loading: false } as UseGeolocationResult
					}
				/>
			</MapSheetLayout>
		</TooltipProvider>,
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const more = () => screen.getByRole("button", { name: /^Mehr/ });
async function openMenu() {
	fireEvent.keyDown(more(), { key: "Enter" });
	await screen.findByRole("menu");
}

it("keeps only zoom, location and the menu on the map", () => {
	for (const name of ["Hineinzoomen", "Herauszoomen", /^Standort/, /^Mehr/])
		expect(screen.getByRole("button", { name })).toBeDefined();
	for (const name of ["Planen", "Zeichnen", "Einstellungen"])
		expect(screen.queryByRole("button", { name })).toBeNull();
});

it("lists the settings first, like the toolbar on larger screens", async () => {
	await openMenu();
	const items = [...screen.getByRole("menu").children];
	expect(items.map((item) => item.textContent?.trim())).toEqual([
		"Einstellungen",
		"Planen",
		"Zeichnen",
	]);
});

it.each([
	["Planen", "planning"],
	["Zeichnen", "drawing"],
])("starts and ends %s from the menu", async (name, mode) => {
	await openMenu();
	fireEvent.click(screen.getByRole("menuitemcheckbox", { name }));
	expect(useAppStore.getState().mode.mode).toBe(mode);
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

	await openMenu();
	const item = screen.getByRole("menuitemcheckbox", { name });
	expect(item.getAttribute("aria-checked")).toBe("true");
	fireEvent.click(item);
	expect(useAppStore.getState().mode.mode).toBe("none");
});

it("opens the settings, shows that they changed, and gets the focus back", async () => {
	await openMenu();
	fireEvent.click(screen.getByRole("menuitem", { name: "Einstellungen" }));
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	expect(screen.getByRole("dialog", { name: "Einstellungen" })).toBeDefined();

	fireEvent.click(screen.getByRole("checkbox", { name: "Abgehängt" }));
	fireEvent.keyDown(document, { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(more().textContent).toBe("Mehr, Einstellungen geändert");
	await waitFor(() => expect(document.activeElement).toBe(more()));
});

it("takes the whole tap that closes the menu, so none of it reaches the map", async () => {
	await openMenu();
	const backdrop = document.querySelector('[data-slot="map-more-backdrop"]')!;
	// The click of the tap that opened the menu.
	fireEvent.click(backdrop);
	expect(backdrop.isConnected).toBe(true);
	fireEvent.pointerDown(backdrop, { pointerType: "touch" });
	expect(screen.getByRole("menu")).toBeDefined();
	expect(backdrop.isConnected).toBe(true);
	fireEvent.click(backdrop);
	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	expect(backdrop.isConnected).toBe(false);
});
