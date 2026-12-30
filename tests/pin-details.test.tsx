import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Id } from "../convex/_generated/dataModel";
import type { Pin } from "../convex/schema";

const { mutate, move, remove, plan, campaignId } = vi.hoisted(() => ({
	move: vi.fn(),
	remove: vi.fn(),
	plan: vi.fn(),
	mutate: vi.fn(),
	campaignId: "campaign-id",
}));
vi.mock("@tanstack/react-router", () => ({
	useParams: () => ({ campaignId }),
}));
vi.mock("@/queries/pins", async (importOriginal) => {
	const original = await importOriginal<typeof import("../src/queries/pins")>();
	return {
		...original,
		useTakeDownPinMutation: () => ({ mutate, isPending: false }),
		useHangAgainPinMutation: () => ({ mutate, isPending: false }),
		useRemovePinMutation: () => ({ mutate: remove, isPending: false }),
		useAddPlannedPinMutation: () => ({ mutate: plan, isPending: false }),
		useUpdatePinColorMutation: () => ({ mutate, isPending: false }),
		useUpdatePinPositionMutation: () => ({ mutate: move, isPending: false }),
	};
});
import { Toaster } from "../src/components/ui/sonner";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { pinQueries } from "../src/queries/pins";
import PinDetailsSheet from "../src/routes/campaigns/$campaignId/-components/pin-details-sheet";
import { defaultFilter, useAppStore } from "../src/store/app-store";

const pin: Pin = {
	_id: "pin-id" as Id<"pins">,
	_creationTime: 1,
	campaignId: campaignId as Id<"campaigns">,
	latitude: 51,
	longitude: 13,
	color: "yellow",
	hangAt: null,
	tookDownAt: null,
};
let client: QueryClient;
const key = pinQueries.list(pin.campaignId).queryKey;

beforeEach(() => {
	mutate.mockReset();
	move.mockReset();
	remove.mockReset();
	plan.mockReset();
	vi.stubGlobal("matchMedia", () => ({
		matches: false,
		addEventListener() {},
		removeEventListener() {},
	}));
	client = new QueryClient({
		defaultOptions: { queries: { retry: false, queryFn: async () => [pin] } },
	});
	client.setQueryData(key, [pin]);
	useAppStore.setState({
		mode: { mode: "focused-pin", focusedPin: { id: pin._id } },
		pinFilter: defaultFilter,
	});
});
afterEach(() => {
	cleanup();
	client.clear();
	useAppStore.setState({ mode: { mode: "none" } });
	vi.unstubAllGlobals();
});

function show() {
	render(
		<QueryClientProvider client={client}>
			<TooltipProvider>
				<PinDetailsSheet />
			</TooltipProvider>
			<Toaster />
		</QueryClientProvider>,
	);
}

it("shows the current color and status when live data changes or an optimistic change rolls back", async () => {
	show();
	expect(
		screen.getByRole("button", { name: "Farbe wählen: Gelb" }),
	).toBeDefined();
	act(() => {
		client.setQueryData(key, [{ ...pin, color: "blue", hangAt: 100 }]);
	});
	await waitFor(() =>
		expect(
			screen.getByRole("button", { name: "Farbe wählen: Blau" }),
		).toBeDefined(),
	);
	expect(screen.getByRole("button", { name: "Plakat abhängen" })).toBeDefined();
	act(() => {
		client.setQueryData(key, [pin]);
	});
	await waitFor(() =>
		expect(
			screen.getByRole("button", { name: "Farbe wählen: Gelb" }),
		).toBeDefined(),
	);
	expect(screen.getByRole("button", { name: "Jetzt aufhängen" })).toBeDefined();
});

it("keeps details open until the server confirms the action", () => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Jetzt aufhängen" }));
	expect(mutate).toHaveBeenCalledOnce();
	expect(useAppStore.getState().mode.mode).toBe("focused-pin");
	act(() => mutate.mock.calls[0][1].onSuccess());
	expect(useAppStore.getState().mode.mode).toBe("none");
});

it("gives every color a name and announces the selected color", () => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Farbe wählen: Gelb" }));
	expect(
		screen.getByRole("button", { name: "Gelb" }).getAttribute("aria-pressed"),
	).toBe("true");
	expect(
		screen.getByRole("button", { name: "Blau" }).getAttribute("aria-pressed"),
	).toBe("false");
});

const focused = { mode: "focused-pin", focusedPin: { id: pin._id } } as const;
const position = { latitude: 52, longitude: 14 };
function pick() {
	act(() =>
		useAppStore.getState().setMode({ ...focused, reposition: { position } }),
	);
}

it("saves a new position only after confirmation and keeps the panel open", () => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
	const save = () =>
		screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement;
	expect(save().disabled).toBe(true);
	pick();
	expect(move).not.toHaveBeenCalled();
	fireEvent.click(save());
	expect(move.mock.calls[0][0]).toEqual({ id: pin._id, ...position });
	// A failed save must leave the picked position available for a retry.
	expect(useAppStore.getState().mode).toMatchObject({
		reposition: { position },
	});
	act(() => move.mock.calls[0][1].onSuccess());
	expect(useAppStore.getState().mode).toEqual(focused);
	expect(screen.getByRole("button", { name: "Verschieben" })).toBeDefined();
});

it.each(["button", "escape"])("cancels repositioning with %s", (how) => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
	pick();
	if (how === "button")
		fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
	else fireEvent.keyDown(document, { key: "Escape" });
	expect(move).not.toHaveBeenCalled();
	expect(useAppStore.getState().mode).toEqual(focused);
});

// Radix dismisses on the click that follows an outside pointer press.
async function clickOutside() {
	fireEvent.pointerDown(document.body);
	await act(async () => {
		fireEvent.click(document.body);
	});
}

it("stays open on outside clicks only while repositioning", async () => {
	show();
	// Radix starts listening for outside pointers a tick after mounting.
	await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
	fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
	await clickOutside();
	expect(useAppStore.getState().mode.mode).toBe("focused-pin");
	fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
	await clickOutside();
	expect(useAppStore.getState().mode.mode).toBe("none");
});

it("stays open when the outside click selects a pin on the map", async () => {
	show();
	await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
	// The map handles the click before it reaches the document.
	const select = () => useAppStore.getState().setMode({ ...focused });
	document.body.addEventListener("click", select, { once: true });
	await clickOutside();
	expect(useAppStore.getState().mode).toEqual(focused);
	// A later click on an empty spot still closes the panel.
	await clickOutside();
	expect(useAppStore.getState().mode.mode).toBe("none");
});

it("offers to bring a deleted pin back exactly as it was", async () => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Löschen" }));
	expect(remove.mock.calls[0][0]).toBe(pin._id);
	// Nothing to undo until the server has really deleted it.
	expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
	act(() => remove.mock.calls[0][1].onSuccess());
	expect(useAppStore.getState().mode.mode).toBe("none");
	fireEvent.click(await screen.findByRole("button", { name: "Rückgängig" }));
	expect(plan).toHaveBeenCalledExactlyOnceWith({
		campaignId: pin.campaignId,
		latitude: pin.latitude,
		longitude: pin.longitude,
		color: pin.color,
	});
});

it("keeps deleting away from the main action", () => {
	show();
	const names = within(screen.getByRole("dialog"))
		.getAllByRole("button")
		.map((button) => button.textContent?.trim());
	expect(names.indexOf("Löschen")).toBeGreaterThan(
		names.indexOf("Verschieben"),
	);
});

it.each([
	[{ hangAt: 100 }, /^Aufgehängt am /],
	[{ hangAt: 100, tookDownAt: 200 }, /^Abgehängt am /],
])("words the status like the settings do", (times, wording) => {
	client.setQueryData(key, [{ ...pin, ...times }]);
	show();
	expect(screen.getByText(wording)).toBeDefined();
});

it("counts down inside the undo button, but not while the tab is hidden", async () => {
	show();
	fireEvent.click(screen.getByRole("button", { name: "Löschen" }));
	act(() => remove.mock.calls[0][1].onSuccess());
	// Found by its name, so the circle adds nothing for screen readers.
	const undo = await screen.findByRole("button", { name: "Rückgängig" });
	const countdown = undo.querySelector<SVGElement>(".toast-countdown")!;
	expect(countdown.style.animationDuration).toBe("8000ms");
	expect(countdown.dataset.paused).toBe("false");
	// Sonner stops its timer in a hidden tab, CSS animations carry on.
	const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
	fireEvent(document, new Event("visibilitychange"));
	expect(countdown.dataset.paused).toBe("true");
	hidden.mockRestore();
	fireEvent(document, new Event("visibilitychange"));
	expect(countdown.dataset.paused).toBe("false");
});
