import type {
	Map as MapLibreMap,
	MapMouseEvent,
	MapTouchEvent,
} from "maplibre-gl";

export type Pixel = { x: number; y: number };

// Reports what a single finger, the left mouse button or a stylus does on the
// map, and keeps MapLibre from panning along. Two fingers still pan and zoom,
// the right button still rotates. Returns a cleanup function.
export function trackMapGesture(
	map: Pick<MapLibreMap, "getCanvas" | "getCanvasContainer" | "on" | "off">,
	{
		onStart,
		onMove,
		onEnd,
		onCancel,
	}: {
		// Returning false ignores the gesture.
		onStart: (pixel: Pixel) => boolean;
		onMove: (pixel: Pixel) => void;
		onEnd: () => void;
		onCancel: () => void;
	},
) {
	const container = map.getCanvasContainer();
	const pointers = new Set<number>();
	let active: { pointerId: number; isStylus: boolean } | null = null;

	function locate(e: PointerEvent): Pixel {
		const rect = container.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	}

	function cancel() {
		if (!active) return;
		active = null;
		onCancel();
	}

	function onPointerDown(e: PointerEvent) {
		pointers.add(e.pointerId);
		if (active) {
			// A second finger means the user wants to move the map. While a stylus
			// is in use it is only the palm, though.
			if (!active.isStylus) cancel();
			return;
		}
		const isStylus = e.pointerType === "pen";
		if (e.button !== 0 || (pointers.size > 1 && !isStylus)) return;
		if (!onStart(locate(e))) return;
		active = { pointerId: e.pointerId, isStylus };
		// Keeps the gesture going when it leaves the map or crosses a button.
		// Captured by the canvas, because it has the cursor of the current tool while
		// its container shows a grabbing hand.
		map.getCanvas().setPointerCapture(e.pointerId);
	}

	function onPointerMove(e: PointerEvent) {
		if (e.pointerId === active?.pointerId) onMove(locate(e));
	}

	function onPointerUp(e: PointerEvent) {
		pointers.delete(e.pointerId);
		if (e.pointerId !== active?.pointerId) return;
		active = null;
		onEnd();
	}

	function onPointerCancel(e: PointerEvent) {
		pointers.delete(e.pointerId);
		if (e.pointerId === active?.pointerId) cancel();
	}

	// MapLibre skips its own handlers for events that are prevented.
	function onMouseDown(e: MapMouseEvent) {
		if (e.originalEvent.button === 0) e.preventDefault();
	}
	function onTouchStart(e: MapTouchEvent) {
		if (e.originalEvent.touches.length === 1 || active?.isStylus)
			e.preventDefault();
	}

	container.addEventListener("pointerdown", onPointerDown);
	container.addEventListener("pointermove", onPointerMove);
	// On the window, because only the active pointer is captured.
	window.addEventListener("pointerup", onPointerUp);
	window.addEventListener("pointercancel", onPointerCancel);
	map.on("mousedown", onMouseDown);
	map.on("touchstart", onTouchStart);
	return () => {
		cancel();
		container.removeEventListener("pointerdown", onPointerDown);
		container.removeEventListener("pointermove", onPointerMove);
		window.removeEventListener("pointerup", onPointerUp);
		window.removeEventListener("pointercancel", onPointerCancel);
		map.off("mousedown", onMouseDown);
		map.off("touchstart", onTouchStart);
	};
}
