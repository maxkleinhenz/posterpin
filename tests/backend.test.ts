import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";

import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.{ts,js}");
const campaign = {
	name: "Campaign",
	color: "yellow",
	latitude: 51,
	longitude: 13,
};

function setup() {
	return convexTest(schema, modules);
}

describe("campaign validation", () => {
	it.each([
		{ name: "   " },
		{ latitude: 91 },
		{ longitude: -181 },
		{ latitude: Number.NaN },
		{ startAt: -1 },
		{ startAt: Number.POSITIVE_INFINITY },
		{ endAt: 100 },
		{ startAt: 200, endAt: 100 },
		{ color: "constructor" },
	])("rejects invalid campaign %j without inserting it", async (invalid) => {
		const t = setup();
		await expect(
			t.mutation(api.campaigns.add, { ...campaign, ...invalid }),
		).rejects.toThrow();
		expect(await t.query(api.campaigns.list)).toEqual([]);
	});

	it("stores the chosen color", async () => {
		const t = setup();
		const id = await t.mutation(api.campaigns.add, {
			...campaign,
			color: "blue",
		});
		expect(await t.query(api.campaigns.getById, { id })).toMatchObject({
			color: "blue",
		});
	});

	it("allows absent dates, trims names, and handles missing or malformed IDs", async () => {
		const t = setup();
		const id = await t.mutation(api.campaigns.add, {
			...campaign,
			name: "  Campaign  ",
		});
		expect(await t.query(api.campaigns.getById, { id })).toMatchObject({
			name: "Campaign",
		});
		expect(
			await t.query(api.campaigns.getById, { id: "not-an-id" }),
		).toBeNull();
		await t.run(async (ctx) => ctx.db.delete(id));
		expect(await t.query(api.campaigns.getById, { id })).toBeNull();
	});
});

describe("campaign editing", () => {
	it("replaces the fields and clears the ones left out", async () => {
		const t = setup();
		const id = await t.mutation(api.campaigns.add, {
			...campaign,
			description: "Old",
			startAt: 100,
			endAt: 200,
		});
		await t.mutation(api.campaigns.update, {
			id,
			name: "  Renamed  ",
			color: "blue",
			latitude: 52,
			longitude: 14,
			startAt: 150,
		});
		const stored = await t.query(api.campaigns.getById, { id });
		expect(stored).toEqual({
			_id: id,
			_creationTime: expect.any(Number),
			name: "Renamed",
			color: "blue",
			latitude: 52,
			longitude: 14,
			startAt: 150,
		});
	});

	it.each([
		{ name: "   " },
		{ name: "x".repeat(201) },
		{ description: "x".repeat(5001) },
		{ latitude: 91 },
		{ endAt: 100 },
		{ startAt: 200, endAt: 100 },
		{ color: "constructor" },
	])("rejects invalid changes %# and keeps the campaign", async (invalid) => {
		const t = setup();
		const id = await t.mutation(api.campaigns.add, campaign);
		const before = await t.query(api.campaigns.getById, { id });
		await expect(
			t.mutation(api.campaigns.update, { id, ...campaign, ...invalid }),
		).rejects.toThrow(/Name|Beschreibung|Koordinaten|Enddatum|Farbe/);
		expect(await t.query(api.campaigns.getById, { id })).toEqual(before);
	});

	it("rejects changes to a deleted campaign", async () => {
		const t = setup();
		const id = await t.mutation(api.campaigns.add, campaign);
		await t.run(async (ctx) => ctx.db.delete(id));
		await expect(
			t.mutation(api.campaigns.update, { id, ...campaign }),
		).rejects.toThrow("Kampagne nicht gefunden");
	});
});

describe("pins", () => {
	it("rejects invalid coordinates and colors on insert and update", async () => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		const args = { campaignId, latitude: 51, longitude: 13, color: "yellow" };
		await expect(
			t.mutation(api.pins.add, { ...args, color: "constructor" }),
		).rejects.toThrow();
		await expect(
			t.mutation(api.pins.addPlanned, { ...args, latitude: 100 }),
		).rejects.toThrow();
		const id = await t.mutation(api.pins.addPlanned, args);
		await expect(
			t.mutation(api.pins.updatePosition, {
				id,
				latitude: 0,
				longitude: Infinity,
			}),
		).rejects.toThrow();
		await expect(
			t.mutation(api.pins.updateColor, { id, color: "invalid" }),
		).rejects.toThrow();
		expect(await t.query(api.pins.getById, { pinId: id })).toMatchObject(args);
	});

	it("rejects insertion and edits for a deleted campaign", async () => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		const args = { campaignId, latitude: 51, longitude: 13, color: "yellow" };
		const id = await t.mutation(api.pins.add, args);
		await t.run(async (ctx) => ctx.db.delete(campaignId));
		await expect(t.mutation(api.pins.add, args)).rejects.toThrow(
			"Kampagne nicht gefunden",
		);
		await expect(t.mutation(api.pins.addPlanned, args)).rejects.toThrow(
			"Kampagne nicht gefunden",
		);
		await expect(
			t.mutation(api.pins.updateColor, { id, color: "blue" }),
		).rejects.toThrow();
	});

	it("enforces the planned → hung → taken down → hung lifecycle", async () => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		const id = await t.mutation(api.pins.addPlanned, {
			campaignId,
			latitude: 51,
			longitude: 13,
			color: "yellow",
		});
		await expect(t.mutation(api.pins.takeDown, { id })).rejects.toThrow();
		await t.mutation(api.pins.updatePosition, {
			id,
			latitude: 52,
			longitude: 14,
		});
		await t.mutation(api.pins.hangAgain, { id });
		await expect(t.mutation(api.pins.hangAgain, { id })).rejects.toThrow();
		await expect(t.mutation(api.pins.remove, { id })).rejects.toThrow();
		await t.mutation(api.pins.updatePosition, {
			id,
			latitude: 53,
			longitude: 15,
		});
		await t.mutation(api.pins.takeDown, { id });
		await expect(t.mutation(api.pins.takeDown, { id })).rejects.toThrow();
		await t.mutation(api.pins.hangAgain, { id });
		expect(await t.query(api.pins.getById, { pinId: id })).toMatchObject({
			tookDownAt: null,
			latitude: 53,
			longitude: 15,
		});
	});

	it("summarizes only the pins of the requested campaign", async () => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		const otherId = await t.mutation(api.campaigns.add, campaign);
		const args = { campaignId, latitude: 51, longitude: 13, color: "red" };
		await t.mutation(api.pins.add, args);
		await t.mutation(api.pins.addPlanned, args);
		await t.mutation(api.pins.takeDown, {
			id: await t.mutation(api.pins.add, args),
		});
		await t.mutation(api.pins.add, { ...args, campaignId: otherId });
		expect(await t.query(api.pins.summary, { campaignId })).toEqual({
			planned: 1,
			hung: 1,
			tookDown: 1,
		});
	});

	it("stamps hang and take-down times from the server clock", async () => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		const id = await t.mutation(api.pins.addPlanned, {
			campaignId,
			latitude: 51,
			longitude: 13,
			color: "yellow",
		});
		const before = Date.now();
		await t.mutation(api.pins.hangAgain, { id });
		const hung = await t.query(api.pins.getById, { pinId: id });
		await t.mutation(api.pins.takeDown, { id });
		const takenDown = await t.query(api.pins.getById, { pinId: id });
		// A device with a skewed clock cannot contribute a contradictory order.
		expect(hung?.hangAt).toBeGreaterThanOrEqual(before);
		expect(takenDown?.tookDownAt).toBeGreaterThanOrEqual(hung?.hangAt ?? 0);
	});

	it("seeds a fresh database with a real campaign and remains idempotent", async () => {
		const t = setup();
		await t.mutation(internal.pins.seed);
		await t.mutation(internal.campaigns.seed);
		await t.mutation(internal.pins.seed);
		const campaigns = await t.query(api.campaigns.list);
		expect(campaigns).toHaveLength(1);
		const pins = await t.query(api.pins.list, { campaignId: campaigns[0]._id });
		expect(pins).toHaveLength(1);
		expect(pins[0].campaignId).toBe(campaigns[0]._id);
	});
});

describe("drawings", () => {
	const point = { latitude: 51, longitude: 13 };

	it("stores points and lines per campaign and erases them", async () => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		const otherId = await t.mutation(api.campaigns.add, campaign);
		const style = { campaignId, color: "red", width: 10 };
		const dot = { ...style, points: [point] };
		const line = {
			...style,
			points: [point, { latitude: 52, longitude: 14 }, point],
		};
		const id = await t.mutation(api.drawings.add, dot);
		await t.mutation(api.drawings.add, line);
		expect(await t.query(api.drawings.list, { campaignId })).toMatchObject([
			dot,
			line,
		]);
		expect(await t.query(api.drawings.list, { campaignId: otherId })).toEqual(
			[],
		);
		await t.mutation(api.drawings.remove, { id });
		await t.mutation(api.drawings.remove, { id });
		expect(await t.query(api.drawings.list, { campaignId })).toMatchObject([
			line,
		]);
	});

	it("stores circles and polygons", async () => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		const style = { campaignId, color: "red", width: 10 };
		const shapes = [
			{ ...style, shape: "circle" as const, points: [point], radius: 250 },
			{
				...style,
				shape: "polygon" as const,
				points: [
					point,
					{ latitude: 52, longitude: 13 },
					{ latitude: 52, longitude: 14 },
				],
			},
		];
		for (const shape of shapes) await t.mutation(api.drawings.add, shape);
		expect(await t.query(api.drawings.list, { campaignId })).toMatchObject(
			shapes,
		);
	});

	it.each([
		{ points: [] },
		{ points: Array.from({ length: 2001 }, () => point) },
		{ points: [point, { latitude: 91, longitude: 13 }] },
		{ color: "constructor" },
		{ width: 7 },
		{ radius: 100 },
		{ shape: "circle" as const },
		{ shape: "circle" as const, radius: 0 },
		{ shape: "circle" as const, radius: Number.NaN },
		{ shape: "circle" as const, radius: 1_000_001 },
		{ shape: "circle" as const, radius: 100, points: [point, point] },
		{ shape: "polygon" as const, points: [point, point] },
		{ shape: "polygon" as const, points: [point, point, point], radius: 100 },
	])("rejects invalid drawings (%#)", async (invalid) => {
		const t = setup();
		const campaignId = await t.mutation(api.campaigns.add, campaign);
		await expect(
			t.mutation(api.drawings.add, {
				campaignId,
				points: [point],
				color: "red",
				width: 10,
				...invalid,
			}),
		).rejects.toThrow();
		expect(await t.query(api.drawings.list, { campaignId })).toEqual([]);
	});
});
