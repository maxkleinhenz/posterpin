export const pinColorNames = [
	"yellow",
	"orange",
	"red",
	"pink",
	"purple",
	"blue",
	"darkblue",
	"darkgreen",
	"lightgreen",
	"gray",
] as const;

export type PinColor = (typeof pinColorNames)[number];

export function isPinColor(value: string): value is PinColor {
	return pinColorNames.some((color) => color === value);
}

export const defaultPinColor: PinColor = "yellow";

export function normalizePinColor(value: string): PinColor {
	return isPinColor(value) ? value : defaultPinColor;
}

export function getPinStatus(pin: {
	hangAt?: number | null;
	tookDownAt?: number | null;
}) {
	if (pin.tookDownAt != null) return "tookDown";
	return pin.hangAt != null ? "hung" : "planned";
}

export type PinSummary = Record<ReturnType<typeof getPinStatus>, number>;

export function summarizePins(
	pins: Parameters<typeof getPinStatus>[0][],
): PinSummary {
	const summary: PinSummary = { planned: 0, hung: 0, tookDown: 0 };
	for (const pin of pins) summary[getPinStatus(pin)]++;
	return summary;
}
