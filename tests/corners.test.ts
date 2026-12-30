import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

// Corners are square, see DESIGN.md. Classes like `rounded-md` follow the radius
// in styles.css and are fine. These are round no matter what it says:
// `rounded-full`, plain `rounded`, and fixed values like `rounded-[4px]`.
const roundClass =
	/(?<![\w-])rounded(?:-[trblse]{1,2})?(?:-full|-\[(?!inherit\])[^\]]+\]|(?![\w-]))/g;

const map = "routes/campaigns/$campaignId";

// Every round shape there may be: how many a file has, and why.
const allowed: Record<string, [count: number, reason: string]> = {
	"components/Pending.tsx": [1, "spinner"],
	"routes/-components/create-campaign.tsx": [2, "GPS dot, color choice"],
	[`${map}/index.tsx`]: [1, "GPS dot"],
	[`${map}/-components/drawing-control.tsx`]: [1, "the pen stroke itself"],
	[`${map}/-components/focused-pin-marker.tsx`]: [1, "ring around a pin"],
	[`${map}/-components/reposition-marker.tsx`]: [1, "ring around a pin"],
	[`${map}/-components/pin-color-popover.tsx`]: [
		3,
		"color choice, and the marks on it",
	],
	[`${map}/-components/pin-settings.tsx`]: [
		3,
		"color choice, and the marks on chosen options",
	],
};

it("has round shapes only where something stands for a point", () => {
	const src = join(import.meta.dirname, "../src");
	const found: Record<string, number> = {};
	for (const path of readdirSync(src, { recursive: true, encoding: "utf8" })) {
		if (!/\.tsx?$/.test(path)) continue;
		const count = readFileSync(join(src, path), "utf8").match(roundClass);
		if (count) found[path.replaceAll("\\", "/")] = count.length;
	}
	expect(found).toEqual(
		Object.fromEntries(
			Object.entries(allowed).map(([path, [count]]) => [path, count]),
		),
	);
});
