import { describe, expect, it } from "vitest";

import { summarizePins } from "../shared/pins";
import {
	describeTimeLeft,
	formatPeriod,
	getCampaignPhase,
	groupCampaigns,
} from "../src/lib/campaign-phase";

const DAY = 24 * 60 * 60 * 1000;
// Local midnight in Germany, as the date picker stores it.
const day = (date: string) => new Date(`${date}T00:00:00+02:00`).getTime();
const now = new Date("2026-09-10T15:00:00+02:00").getTime();

describe("getCampaignPhase", () => {
	it.each([
		[{}, "running"],
		[{ startAt: null, endAt: null }, "running"],
		[{ startAt: day("2026-09-01") }, "running"],
		[{ startAt: day("2026-09-11") }, "upcoming"],
		[{ startAt: day("2026-09-01"), endAt: day("2026-09-09") }, "ended"],
		// The end date is the last day of the campaign, not the moment it stops.
		[{ startAt: day("2026-09-01"), endAt: day("2026-09-10") }, "running"],
	])("%j is %s", (campaign, phase) => {
		expect(getCampaignPhase(campaign, now)).toBe(phase);
	});
});

it("puts the most pressing campaign of every phase first", () => {
	const campaigns = [
		{ name: "open", startAt: day("2026-09-01") },
		{
			name: "ends late",
			startAt: day("2026-09-01"),
			endAt: day("2026-09-30"),
		},
		{
			name: "ends soon",
			startAt: day("2026-09-01"),
			endAt: day("2026-09-12"),
		},
		{ name: "starts late", startAt: day("2026-12-01") },
		{ name: "starts soon", startAt: day("2026-10-01") },
		{ name: "long ago", startAt: 0, endAt: day("2025-01-01") },
		{ name: "just over", startAt: 0, endAt: day("2026-09-01") },
	];
	const groups = groupCampaigns(campaigns, now);
	const names = (list: { name: string }[]) => list.map(({ name }) => name);
	expect(names(groups.running)).toEqual(["ends soon", "ends late", "open"]);
	expect(names(groups.upcoming)).toEqual(["starts soon", "starts late"]);
	expect(names(groups.ended)).toEqual(["just over", "long ago"]);
});

it.each([
	[{ startAt: day("2026-09-11") }, "Startet morgen"],
	[{ startAt: day("2026-09-13") }, "Startet in 3 Tagen"],
	[{ startAt: 0, endAt: day("2026-09-10") }, "Endet heute"],
	[{ startAt: 0, endAt: day("2026-09-11") }, "Endet morgen"],
	[{ startAt: 0, endAt: day("2026-09-13") }, "Endet in 3 Tagen"],
	[{ startAt: 0, endAt: now - 5 * DAY }, null],
	[{ startAt: 0 }, null],
	[{}, null],
])("describes the time left of %j as %s", (campaign, expected) => {
	expect(describeTimeLeft(campaign, now)).toBe(expected);
});

it("formats the period without repeating the year", () => {
	const format = (startAt?: number, endAt?: number) =>
		formatPeriod({ startAt, endAt }, "Europe/Berlin");
	expect(format()).toBe("Ohne Zeitraum");
	expect(format(day("2026-09-01"))).toBe("Ab 1. September 2026");
	expect(format(undefined, day("2026-09-30"))).toBe("Bis 30. September 2026");
	expect(format(day("2026-09-01"), day("2026-09-30"))).toBe(
		"1. September – 30. September 2026",
	);
	expect(format(day("2026-09-01"), day("2027-05-02"))).toBe(
		"1. September 2026 – 2. Mai 2027",
	);
	expect(format(day("2026-09-01"), day("2026-09-01"))).toBe(
		"1. September 2026",
	);
});

describe("summarizePins", () => {
	it("counts pins by status", () => {
		expect(
			summarizePins([
				{ hangAt: null },
				{ hangAt: 1 },
				{ hangAt: 1, tookDownAt: null },
				{ hangAt: 1, tookDownAt: 2 },
				{ hangAt: 1, tookDownAt: 2 },
			]),
		).toEqual({ planned: 1, hung: 2, tookDown: 2 });
		expect(summarizePins([])).toEqual({ planned: 0, hung: 0, tookDown: 0 });
	});
});
