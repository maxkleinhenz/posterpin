import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Id } from "../convex/_generated/dataModel";
import type { Campaign } from "../convex/schema";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: PropsWithChildren) => <a href="/">{children}</a>,
	useHydrated: () => true,
}));

import type { PinSummary } from "../shared/pins";
import { pinQueries } from "../src/queries/pins";
import CampaignBoard from "../src/routes/-components/campaign-board";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-09-10T15:00:00+02:00").getTime();
const running = {};
const upcoming = { startAt: now + 5 * DAY };
const ended = { startAt: now - 20 * DAY, endAt: now - 10 * DAY };

let client: QueryClient;
beforeEach(() => {
	client = new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: Infinity,
				// Whatever has not been set below is still loading.
				queryFn: () => new Promise(() => {}),
			},
		},
	});
});
afterEach(() => {
	cleanup();
	client.clear();
});

type Row = [
	name: string,
	period: Pick<Campaign, "startAt" | "endAt">,
	summary?: Partial<PinSummary>,
];
function show(...rows: Row[]) {
	const campaigns = rows.map(([name, period, summary]): Campaign => {
		const _id = name as Id<"campaigns">;
		if (summary)
			client.setQueryData(pinQueries.summary(_id).queryKey, {
				planned: 0,
				hung: 0,
				tookDown: 0,
				...summary,
			});
		return {
			_id,
			_creationTime: 1,
			name,
			color: "yellow",
			latitude: 51,
			longitude: 13,
			...period,
		};
	});
	render(
		<QueryClientProvider client={client}>
			<CampaignBoard campaigns={campaigns} now={now} />
		</QueryClientProvider>,
	);
}
const section = (title: string) =>
	screen.getByRole("heading", { level: 2, name: title }).closest("section")!;

it("folds away ended campaigns that need nothing more", () => {
	show(
		["overdue", ended, { hung: 3, tookDown: 2 }],
		["cleared", ended, { tookDown: 5 }],
		["never used", ended, {}],
	);
	const done = screen.getByText("Nichts zu tun (2)").closest("details")!;
	expect(done.open).toBe(false);
	expect(within(done).getByText("cleared")).toBeDefined();
	expect(within(done).getByText("never used")).toBeDefined();
	expect(within(done).queryByText("overdue")).toBeNull();
	expect(within(section("Überfällig")).getByText("overdue")).toBeDefined();
});

it("does not call an ended campaign overdue until its posters are known", () => {
	show(["loading", ended]);
	expect(screen.queryByRole("heading", { name: "Überfällig" })).toBeNull();
	expect(within(section("Beendet")).getByText("loading")).toBeDefined();
	expect(screen.queryByText(/Nichts zu tun/)).toBeNull();
});

it("shows only the accordion when all ended campaigns are cleared", () => {
	show(["cleared", ended, { tookDown: 5 }]);
	expect(screen.queryByRole("heading", { name: "Überfällig" })).toBeNull();
	expect(screen.queryByRole("heading", { name: "Beendet" })).toBeNull();
	expect(screen.getByText("Nichts zu tun (1)")).toBeDefined();
});

it("never folds away running or upcoming campaigns, even without posters", () => {
	show(["empty", running, {}], ["soon", upcoming, {}]);
	expect(within(section("Läuft")).getByText("empty")).toBeDefined();
	expect(within(section("Demnächst")).getByText("soon")).toBeDefined();
	expect(screen.queryByText(/Nichts zu tun/)).toBeNull();
});

it("sums up in every header what matters in that phase", () => {
	show(
		["a", running, { hung: 1200, planned: 7 }],
		["b", running, { hung: 34 }],
		["c", upcoming, { planned: 1 }],
		["d", ended, { hung: 3 }],
		["e", ended, { hung: 4, tookDown: 9 }],
	);
	expect(
		within(section("Läuft")).getByText("1.234 Plakate hängen"),
	).toBeDefined();
	expect(
		within(section("Demnächst")).getByText("1 Plakat geplant"),
	).toBeDefined();
	expect(
		within(section("Überfällig")).getByText("7 Plakate abhängen"),
	).toBeDefined();
});

it("shows no sum that is zero or still incomplete", () => {
	show(["a", running, { hung: 5 }], ["b", running], ["c", upcoming, {}]);
	expect(screen.queryByText(/Plakate? hängen$/)).toBeNull();
	expect(screen.queryByText(/Plakate? geplant$/)).toBeNull();
});

it("draws an empty bar only when there really are no posters", () => {
	show(["empty", running, {}], ["loading", running]);
	const bar = (text: string) =>
		screen.getByText(text).closest("li")!.querySelector("div[aria-hidden]");
	expect(bar("Noch keine Plakate")).not.toBeNull();
	expect(bar("Noch keine Plakate")!.childElementCount).toBe(0);
	expect(bar("Lade Plakate …")).toBeNull();
});
