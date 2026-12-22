import type {
	Map as MapLibreMap,
	MapMouseEvent,
	MapTouchEvent,
} from "maplibre-gl";

export type Pixel = { x: number; y: number };

type Gesture = {
	pointerId: number;
	isStylus: boolean;
	last: Pixel;
	isResumed: boolean;
};

// Reports what a single finger, the left mouse button or a stylus does on the
// map, and keeps MapLibre from panning along. Two fingers still pan and zoom,
// the right button still rotates, and dragging with the middle button or
// while holding Space pans. Returns a cleanup function.
export function trackMapGesture(
	map: Pick<
		MapLibreMap,
		"getCanvas" | "getCanvasContainer" | "on" | "off" | "panBy"
	>,
	{
		onStart,
		onMove,
		onEnd,
		onCancel,
	}: {
		// Returning false ignores the gesture.
		onStart: (pixel: Pixel) => boolean;
		onMove: (pixel: Pixel) => void;
		// Next to a pan with Space, a gesture without movement is not a tap.
		onEnd: (ignoreTap: boolean) => void;
		onCancel: () => void;
	},
) {
	const container = map.getCanvasContainer();
	const pointers = new Set<number>();
	let active: Gesture | null = null;

	let panning: {
		pointerId: number;
		last: Pixel;
		// Set when releasing Space hands the pointer back to the tool.
		resume: { isStylus: boolean } | null;
	} | null = null;
	let isSpaceHeld = false;

	// Styled in styles.css. The cursor itself is owned by the map component.
	function updateCursor() {
		if (panning) container.dataset.pan = "active";
		else if (isSpaceHeld) container.dataset.pan = "ready";
		else delete container.dataset.pan;
	}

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
		if (panning) return;
		if (e.button === 1 || (e.button === 0 && isSpaceHeld)) {
			panning = {
				pointerId: e.pointerId,
				last: locate(e),
				resume: e.button === 0 ? { isStylus: e.pointerType === "pen" } : null,
			};
			map.getCanvas().setPointerCapture(e.pointerId);
			updateCursor();
			return;
		}
		const isStylus = e.pointerType === "pen";
		if (e.button !== 0 || (pointers.size > 1 && !isStylus)) return;
		const pixel = locate(e);
		if (!onStart(pixel)) return;
		active = {
			pointerId: e.pointerId,
			isStylus,
			last: pixel,
			isResumed: false,
		};
		// Keeps the gesture going when it leaves the map or crosses a button.
		// Captured by the canvas, because it has the cursor of the current tool while
		// its container shows a grabbing hand.
		map.getCanvas().setPointerCapture(e.pointerId);
	}

	function onPointerMove(e: PointerEvent) {
		if (e.pointerId === panning?.pointerId) {
			const pixel = locate(e);
			const { last } = panning;
			panning.last = pixel;
			// The original event marks this as a user's move, which ends follow mode.
			map.panBy(
				[last.x - pixel.x, last.y - pixel.y],
				{ duration: 0 },
				{ originalEvent: e },
			);
			return;
		}
		if (e.pointerId !== active?.pointerId) return;
		active.last = locate(e);
		onMove(active.last);
	}

	function stopPanning(e: PointerEvent) {
		if (e.pointerId !== panning?.pointerId) return;
		panning = null;
		updateCursor();
	}

	function onPointerUp(e: PointerEvent) {
		pointers.delete(e.pointerId);
		stopPanning(e);
		if (e.pointerId !== active?.pointerId) return;
		const { isResumed } = active;
		active = null;
		onEnd(isResumed);
	}

	function onPointerCancel(e: PointerEvent) {
		pointers.delete(e.pointerId);
		stopPanning(e);
		if (e.pointerId === active?.pointerId) cancel();
	}

	function onKeyDown(e: KeyboardEvent) {
		if (e.code !== "Space") return;
		// Away from the map, Space keeps activating the focused button.
		if (!isSpaceHeld && !active && !container.matches(":hover")) return;
		// Over the map it must not, and the toolbar often still has the focus.
		e.preventDefault();
		isSpaceHeld = true;
		if (active) {
			// The pressed button moves the map from here on.
			const { pointerId, last, isStylus } = active;
			panning = { pointerId, last, resume: { isStylus } };
			active = null;
			onEnd(true);
		}
		updateCursor();
	}
	function onKeyUp(e: KeyboardEvent) {
		if (e.code !== "Space" || !isSpaceHeld) return;
		e.preventDefault();
		releaseSpace();
		if (!panning?.resume) return;
		// The button is still down, so the tool continues from here.
		const { pointerId, last, resume } = panning;
		panning = null;
		updateCursor();
		if (onStart(last)) active = { pointerId, last, ...resume, isResumed: true };
	}
	function releaseSpace() {
		isSpaceHeld = false;
		updateCursor();
	}

	// MapLibre skips its own handlers for events that are prevented.
	function onMouseDown(e: MapMouseEvent) {
		if (e.originalEvent.button === 0) e.preventDefault();
		// Keeps browsers from starting their middle-click scrolling.
		if (e.originalEvent.button === 1) e.originalEvent.preventDefault();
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
	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("keyup", onKeyUp);
	window.addEventListener("blur", releaseSpace);
	map.on("mousedown", onMouseDown);
	map.on("touchstart", onTouchStart);
	return () => {
		cancel();
		delete container.dataset.pan;
		container.removeEventListener("pointerdown", onPointerDown);
		container.removeEventListener("pointermove", onPointerMove);
		window.removeEventListener("pointerup", onPointerUp);
		window.removeEventListener("pointercancel", onPointerCancel);
		window.removeEventListener("keydown", onKeyDown);
		window.removeEventListener("keyup", onKeyUp);
		window.removeEventListener("blur", releaseSpace);
		map.off("mousedown", onMouseDown);
		map.off("touchstart", onTouchStart);
	};
}
