import { defineSchema, defineTable } from "convex/server";
import type { Infer } from "convex/values";
import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";

const schema = defineSchema({
	pins: defineTable({
		longitude: v.number(),
		latitude: v.number(),
		campaignId: v.id("campaigns"),
		color: v.string(),
		hangAt: v.optional(v.nullable(v.number())),
		tookDownAt: v.optional(v.nullable(v.number())),
	})
		.index("by_campaign", ["campaignId"])
		.index("by_hang_at", ["hangAt"]),
	// Drawings for planning. Without a shape they are pen strokes: a single point
	// is a dot, several form a line. A circle has its center as the only point,
	// and the points of a polygon are its corners, without repeating the first.
	drawings: defineTable({
		campaignId: v.id("campaigns"),
		shape: v.optional(v.union(v.literal("circle"), v.literal("polygon"))),
		points: v.array(v.object({ longitude: v.number(), latitude: v.number() })),
		color: v.string(),
		width: v.number(),
		// In meters, for circles only.
		radius: v.optional(v.number()),
	}).index("by_campaign", ["campaignId"]),
	campaigns: defineTable({
		name: v.string(),
		description: v.optional(v.string()),
		color: v.string(),
		longitude: v.number(),
		latitude: v.number(),
		startAt: v.optional(v.nullable(v.number())),
		endAt: v.optional(v.nullable(v.number())),
	}).index("by_start_at", ["startAt"]),
	products: defineTable({
		title: v.string(),
		imageId: v.string(),
		price: v.number(),
	}),
	todos: defineTable({
		text: v.string(),
		completed: v.boolean(),
	}),
});

export default schema;

export type Pin = Doc<"pins">;
const pin = schema.tables.pins.validator;
export const insertPinSchema = v.object({
	latitude: pin.fields.latitude,
	longitude: pin.fields.longitude,
	campaignId: pin.fields.campaignId,
	color: pin.fields.color,
});
export type InsertPin = Infer<typeof insertPinSchema>;

// The hang/take-down moments come from the server clock: a device whose clock
// is skewed would otherwise write times that contradict the pin's own history.
export const takePinDownSchema = v.object({
	id: v.id("pins"),
});
export type TakePinDown = Infer<typeof takePinDownSchema>;

export const hangPinAgainSchema = v.object({
	id: v.id("pins"),
});
export type HangPinAgain = Infer<typeof hangPinAgainSchema>;

export const updatePinColorSchema = v.object({
	id: v.id("pins"),
	color: pin.fields.color,
});
export type UpdatePinColor = Infer<typeof updatePinColorSchema>;

export const insertDrawingSchema = schema.tables.drawings.validator;
export type InsertDrawing = Infer<typeof insertDrawingSchema>;

export type Campaign = Doc<"campaigns">;
const campaign = schema.tables.campaigns.validator;
export const insertCampaignSchema = v.object({
	name: campaign.fields.name,
	description: campaign.fields.description,
	color: campaign.fields.color,
	longitude: campaign.fields.longitude,
	latitude: campaign.fields.latitude,
	startAt: campaign.fields.startAt,
	endAt: campaign.fields.endAt,
});
export type InsertCampaign = Infer<typeof insertCampaignSchema>;

// Replaces all fields: an optional one that is left out gets cleared.
export const updateCampaignSchema = v.object({
	id: v.id("campaigns"),
	...insertCampaignSchema.fields,
});
export type UpdateCampaign = Infer<typeof updateCampaignSchema>;
