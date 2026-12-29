import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
	document.addEventListener("visibilitychange", onChange);
	return () => document.removeEventListener("visibilitychange", onChange);
}

// A circle that empties until its toast closes. `duration` has to match the
// one of the toast. Sonner holds its timer while the toast is hovered, pressed,
// or in a hidden tab, so the circle waits as well: see `.toast-countdown` in
// styles.css for the first two.
export function ToastCountdown({ duration }: { duration: number }) {
	const hidden = useSyncExternalStore(
		subscribe,
		() => document.hidden,
		() => false,
	);

	return (
		<svg
			aria-hidden
			viewBox="0 0 16 16"
			className="size-4 -rotate-90"
			fill="none"
			stroke="currentColor"
			strokeWidth={2}
		>
			<circle cx={8} cy={8} r={7} opacity={0.3} />
			<circle
				cx={8}
				cy={8}
				r={7}
				pathLength={1}
				strokeDasharray={1}
				className="toast-countdown"
				data-paused={hidden}
				style={{ animationDuration: `${duration}ms` }}
			/>
		</svg>
	);
}
