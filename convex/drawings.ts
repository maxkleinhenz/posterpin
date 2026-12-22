import { ConvexError, v } from "convex/values";

import { isPenWidth, MAX_DRAWING_POINTS } from "../shared/drawings";
import { mutation, query } from "./_generated/server";
import { insertDrawingSchema } from "./schema";
import {
	requireCampaign,
	validateColor,
	validateCoordinates,
} from "./validation";

export const list = query({
	args: { campaignId: v.id("campaigns") },
	handler: async (ctx, args) => {
		// Oldest first, so newer strokes are painted on top.
		return await ctx.db
			.query("drawings")
			.withIndex("by_campaign", (q) => q.eq("campaignId", args.campaignId))
			.collect();
	},
});

export const add = mutation({
	args: insertDrawingSchema,
	handler: async (ctx, args) => {
		if (args.points.length < 1 || args.points.length > MAX_DRAWING_POINTS)
			throw new ConvexError(
				`Eine Zeichnung muss zwischen 1 und ${MAX_DRAWING_POINTS} Punkte haben.`,
			);
		for (const point of args.points)
			validateCoordinates(point.latitude, point.longitude);
		validateColor(args.color);
		if (!isPenWidth(args.width))
			throw new ConvexError("Unbekannte Strichstärke.");
		await requireCampaign(ctx, args.campaignId);
		return await ctx.db.insert("drawings", args);
	},
});

export const remove = mutation({
	args: { id: v.id("drawings") },
	handler: async (ctx, { id }) => {
		// Someone else may have erased it already, which is just as well.
		if (await ctx.db.get("drawings", id)) await ctx.db.delete("drawings", id);
	},
});
