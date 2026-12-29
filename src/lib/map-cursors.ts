const pin =
	'<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/>';
const crosshair = '<path d="M8 2v12"/><path d="M2 8h12"/>';

// An icon for each mode as its cursor. Black on a white outline and
// filled white, so that they stand out on every map style. The hotspot is the
// spot of the icon that acts on the map.
function iconCursor(paths: string, hotspot: string) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="white" stroke-linecap="round" stroke-linejoin="round"><g stroke="white" stroke-width="3.5">${paths}</g><g stroke="black" stroke-width="1.5">${paths}</g></svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotspot}, crosshair`;
}

export const mapCursors = {
	// The tip of the pin.
	planning: iconCursor(`${pin}<path d="M12 7v6"/><path d="M9 10h6"/>`, "12 22"),
	// Also a pin, because a click puts it down there. Arrows would suggest
	// dragging the pin or the map.
	reposition: iconCursor(`${pin}<circle cx="12" cy="10" r="3"/>`, "12 22"),
	// The tip of the pencil.
	pen: iconCursor(
		'<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
		"2 22",
	),
	// The rubbing corner.
	eraser: iconCursor(
		'<path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"/><path d="m5.082 11.09 8.828 8.828"/>',
		"7 20",
	),
	// These place exact points, so the shape only sits next to a crosshair.
	circle: iconCursor(`${crosshair}<circle cx="18" cy="18" r="4"/>`, "8 8"),
	polygon: iconCursor(
		`${crosshair}<path d="m18 13.5 4.5 3.3-1.7 5.2h-5.6l-1.7-5.2z"/>`,
		"8 8",
	),
} as const;
