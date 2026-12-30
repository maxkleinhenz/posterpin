// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Id } from "../convex/_generated/dataModel";
import type { Campaign } from "../convex/schema";

const { mutateAsync, map } = vi.hoisted(() => ({
	mutateAsync: vi.fn(),
	map: { props: {} as Record<string, unknown> },
}));
vi.mock("@/queries/campaigns", () => ({
	useUpdateCampaignMutation: () => ({ mutateAsync, isPending: false }),
}));
vi.mock("@/env", () => ({ env: { VITE_MAPTILER_KEY: "test" } }));
vi.mock("react-map-gl/maplibre", () => ({
	default: (props: Record<string, unknown>) => {
		map.props = props;
		return null;
	},
	Marker: () => null,
}));
vi.mock("@tanstack/react-router", () => ({
	ClientOnly: ({ children }: PropsWithChildren) => children,
}));

import { TooltipProvider } from "../src/components/ui/tooltip";
import EditCampaign from "../src/routes/campaigns/$campaignId/-components/edit-campaign";

const startAt = new Date(2026, 8, 1).getTime();
const endAt = new Date(2026, 8, 20).getTime();
const campaign: Campaign = {
	_id: "campaign-id" as Id<"campaigns">,
	_creationTime: 1,
	name: "Sommerfest",
	description: "Am See",
	color: "blue",
	latitude: 48.1,
	longitude: 11.5,
	startAt,
	endAt,
};

beforeEach(() => {
	mutateAsync.mockReset().mockResolvedValue(null);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function tree(current: Campaign) {
	return (
		<TooltipProvider>
			<EditCampaign campaign={current} />
		</TooltipProvider>
	);
}

const open = () =>
	fireEvent.click(screen.getByRole("button", { name: "Kampagne bearbeiten" }));
const save = () =>
	fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
const nameInput = () => screen.getByLabelText<HTMLInputElement>("Name");

it("starts with the campaign's values and keeps the ones not changed", async () => {
	render(tree(campaign));
	open();
	expect(map.props.initialViewState).toMatchObject({
		latitude: 48.1,
		longitude: 11.5,
	});
	fireEvent.change(nameInput(), { target: { value: "Herbstfest" } });
	save();
	await waitFor(() => expect(mutateAsync).toHaveBeenCalledOnce());
	expect(mutateAsync.mock.calls[0][0]).toEqual({
		id: "campaign-id",
		name: "Herbstfest",
		description: "Am See",
		color: "blue",
		latitude: 48.1,
		longitude: 11.5,
		startAt,
		endAt,
	});
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("removes the end date and the description", async () => {
	render(tree(campaign));
	open();
	fireEvent.change(screen.getByLabelText("Beschreibung (optional)"), {
		target: { value: "" },
	});
	fireEvent.click(
		screen.getAllByRole("button", { name: "Datum entfernen" })[1],
	);
	save();
	await waitFor(() => expect(mutateAsync).toHaveBeenCalledOnce());
	expect(mutateAsync.mock.calls[0][0]).toMatchObject({
		startAt,
		endAt: undefined,
		description: undefined,
	});
});

it("opens campaigns stored without dates or with an unknown color", async () => {
	render(tree({ ...campaign, color: "teal", startAt: null, endAt: undefined }));
	open();
	save();
	await waitFor(() => expect(mutateAsync).toHaveBeenCalledOnce());
	expect(mutateAsync.mock.calls[0][0]).toMatchObject({
		color: "yellow",
		startAt: undefined,
		endAt: undefined,
	});
});

it("drops cancelled changes and shows the latest campaign when reopened", () => {
	const view = render(tree(campaign));
	open();
	fireEvent.change(nameInput(), { target: { value: "Verworfen" } });
	fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
	view.rerender(tree({ ...campaign, name: "Von jemand anderem" }));
	open();
	expect(nameInput().value).toBe("Von jemand anderem");
});

it("keeps what is being typed when the campaign changes meanwhile", () => {
	const view = render(tree(campaign));
	open();
	fireEvent.change(nameInput(), { target: { value: "Entwurf" } });
	view.rerender(tree({ ...campaign, name: "Von jemand anderem" }));
	expect(nameInput().value).toBe("Entwurf");
});

it("does not register its map as the default one of the campaign page", () => {
	// MapProvider throws on a second default map, and closing the dialog would
	// take the page's own map away from its controls.
	render(tree(campaign));
	open();
	expect(map.props.id).toBeTruthy();
	expect(map.props.id).not.toBe("default");
});

it("only lets the map move after asking for it", () => {
	render(tree(campaign));
	open();
	const isLocked = () => document.querySelector("[inert]") !== null;
	expect(isLocked()).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Mittelpunkt ändern" }));
	expect(isLocked()).toBe(false);
	fireEvent.click(screen.getByRole("button", { name: "Fertig" }));
	expect(isLocked()).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Mittelpunkt ändern" }));
	fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
	open();
	expect(isLocked()).toBe(true);
});

it("opens a German calendar on the selected month and keeps a day picked again", () => {
	render(tree(campaign));
	open();
	fireEvent.click(screen.getByLabelText("Startdatum (optional)"));
	const month = screen.getByLabelText<HTMLSelectElement>("Monat auswählen");
	expect(month.selectedOptions[0].textContent).toBe("September");
	expect(
		screen.getAllByRole("columnheader", { hidden: true })[0].textContent,
	).toBe("Mo");
	fireEvent.click(
		screen.getByRole("button", { name: /1\. September 2026.*ausgewählt/ }),
	);
	expect(screen.queryByLabelText("Monat auswählen")).toBeNull();
	expect(screen.getByLabelText("Startdatum (optional)").textContent).not.toBe(
		"Datum wählen",
	);
});
