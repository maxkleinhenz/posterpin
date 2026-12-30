// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-query", () => ({ useIsMutating: () => 0 }));
vi.mock("@tanstack/react-router", () => ({
	useParams: () => ({ campaignId: "campaign-id" }),
}));
vi.mock("@/queries/pins", () => ({
	useAddPinMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { TooltipProvider } from "../src/components/ui/tooltip";
import type { UseGeolocationResult } from "../src/lib/use-geolocation";
import PinControl from "../src/routes/campaigns/$campaignId/-components/pin-control";
import { useAppStore } from "../src/store/app-store";

beforeEach(() => {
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

function show(location: Partial<UseGeolocationResult>) {
	const refreshLocation = vi.fn();
	render(
		<PinControl
			canSetPins={false}
			geolocation={
				{
					supported: true,
					loading: false,
					error: null,
					refreshLocation,
					...location,
				} as UseGeolocationResult
			}
		/>,
		{ wrapper: TooltipProvider },
	);
	return refreshLocation;
}
const status = () => screen.getByRole("status").textContent;
const retry = () => screen.queryByRole("button", { name: "Erneut versuchen" });

it("does not call the location unavailable while still looking for it", () => {
	show({ loading: true });
	expect(status()).toBe("Standort wird ermittelt…");
	expect(retry()).toBeNull();
});

it("offers to look for the location again after a failure", () => {
	const refreshLocation = show({
		error: { code: 3 } as GeolocationPositionError,
	});
	expect(status()).toBe("Standort nicht verfügbar");
	fireEvent.click(retry()!);
	expect(refreshLocation).toHaveBeenCalledOnce();
});

it("asks for access when it was denied", () => {
	show({ error: { code: 1 } as GeolocationPositionError });
	expect(status()).toBe("Bitte erlaube den Standortzugriff.");
	expect(retry()).toBeTruthy();
});

it("offers no retry where locations are not supported", () => {
	show({ supported: false });
	expect(retry()).toBeNull();
});

it("shows and changes the color while planning", () => {
	useAppStore.getState().setMode({ mode: "planning" });
	show({ loading: true });
	fireEvent.click(screen.getByRole("button", { name: "Farbe wählen: Gelb" }));
	fireEvent.click(screen.getByRole("button", { name: "Blau" }));
	expect(useAppStore.getState().pinColor).toBe("blue");
	// Closed, so that the next tap on the map plans a poster.
	expect(screen.queryByText("Farbwahl")).toBeNull();
	expect(
		screen.getByRole("button", { name: "Farbe wählen: Blau" }),
	).toBeTruthy();
});
