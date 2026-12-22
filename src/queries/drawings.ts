import { convexQuery } from "@convex-dev/react-query";
import { useMutation } from "@tanstack/react-query";
import type { OptimisticLocalStore } from "convex/browser";
import { useMutation as useConvexMutation } from "convex/react";
import type { InsertDrawing } from "convex/schema";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

const optimisticIdPrefix = "optimistic-";

// Drawings that are still being saved have no real ID to refer to yet.
export function isSavedDrawingId(id: string): id is Id<"drawings"> {
	return !id.startsWith(optimisticIdPrefix);
}

export const drawingQueries = {
	list: (campaignId: Id<"campaigns">) =>
		convexQuery(api.drawings.list, { campaignId }),
};

// Convex invokes this callback when mutating/replaying, never during render.
function optimisticallyAddDrawing(
	store: OptimisticLocalStore,
	drawing: InsertDrawing,
) {
	const args = { campaignId: drawing.campaignId };
	const drawings = store.getQuery(api.drawings.list, args);
	if (!drawings) return;
	store.setQuery(api.drawings.list, args, [
		...drawings,
		{
			...drawing,
			_id: `${optimisticIdPrefix}${crypto.randomUUID()}` as Id<"drawings">,
			_creationTime: Date.now(),
		},
	]);
}

export function useAddDrawingMutation() {
	const mutationFn = useConvexMutation(api.drawings.add).withOptimisticUpdate(
		optimisticallyAddDrawing,
	);
	return useMutation({ mutationFn });
}

export function useRemoveDrawingMutation() {
	const mutationFn = useConvexMutation(
		api.drawings.remove,
	).withOptimisticUpdate((store, { id }) => {
		for (const { args, value } of store.getAllQueries(api.drawings.list)) {
			if (!value) continue;
			store.setQuery(
				api.drawings.list,
				args,
				value.filter((drawing) => drawing._id !== id),
			);
		}
	});
	return useMutation({ mutationFn });
}
