// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	hasFreshLocation,
	LOCATION_REFRESH_MS,
	MAX_LOCATION_AGE_MS,
	useGeolocation,
} from "../src/lib/use-geolocation";

let success: PositionCallback;
let failure: PositionErrorCallback;
const clearWatch = vi.fn();
const getCurrentPosition = vi.fn();
const position = () =>
	({
		coords: {
			latitude: 51,
			longitude: 13,
			accuracy: 10,
			altitude: null,
			altitudeAccuracy: null,
			heading: null,
			speed: null,
		},
		timestamp: Date.now(),
	}) as GeolocationPosition;

beforeEach(() => {
	vi.useFakeTimers();
	Object.defineProperty(navigator, "geolocation", {
		configurable: true,
		value: {
			watchPosition: vi.fn((onSuccess, onError) => {
				success = onSuccess;
				failure = onError;
				return 7;
			}),
			clearWatch,
			getCurrentPosition,
		},
	});
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
	getCurrentPosition.mockReset();
});

describe("GPS freshness", () => {
	it("keeps a recent fix through temporary errors until it expires", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		act(() => success(position()));
		act(() =>
			failure({ code: 3, message: "Timeout" } as GeolocationPositionError),
		);
		expect(hasFreshLocation(result.current)).toBe(true);
		act(() => vi.advanceTimersByTime(MAX_LOCATION_AGE_MS));
		expect(result.current.latitude).toBeNull();
		expect(hasFreshLocation(result.current)).toBe(false);
		// The reason stays available, and the retry button is enabled.
		expect(result.current.error?.code).toBe(3);
		expect(result.current.loading).toBe(false);
	});

	it("drops the fix and stops polling when access is denied", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		act(() => success(position()));
		act(() =>
			failure({ code: 1, message: "Denied" } as GeolocationPositionError),
		);
		expect(result.current.latitude).toBeNull();
		act(() => vi.advanceTimersByTime(MAX_LOCATION_AGE_MS));
		expect(getCurrentPosition).not.toHaveBeenCalled();
	});

	it("stays available while stationary, without restarting the watch", () => {
		getCurrentPosition.mockImplementation((onSuccess: PositionCallback) =>
			onSuccess(position()),
		);
		const { result } = renderHook(() =>
			useGeolocation({ autoStart: true, maximumAge: 10_000 }),
		);
		act(() => success(position()));
		for (let elapsed = 0; elapsed < MAX_LOCATION_AGE_MS * 4; elapsed += 1000) {
			act(() => vi.advanceTimersByTime(1000));
			expect(hasFreshLocation(result.current)).toBe(true);
		}
		expect(getCurrentPosition).toHaveBeenLastCalledWith(
			expect.any(Function),
			expect.any(Function),
			expect.objectContaining({ maximumAge: 0 }),
		);
		expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(1);
	});

	it("does not poll while the permission prompt is still open", () => {
		renderHook(() => useGeolocation({ autoStart: true }));
		act(() => vi.advanceTimersByTime(MAX_LOCATION_AGE_MS));
		expect(getCurrentPosition).not.toHaveBeenCalled();
	});

	it("recovers by itself after the fix expired", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		act(() => success(position()));
		act(() => vi.advanceTimersByTime(MAX_LOCATION_AGE_MS));
		expect(hasFreshLocation(result.current)).toBe(false);
		getCurrentPosition.mockImplementation((onSuccess: PositionCallback) =>
			onSuccess(position()),
		);
		act(() => vi.advanceTimersByTime(LOCATION_REFRESH_MS));
		expect(hasFreshLocation(result.current)).toBe(true);
	});

	it("ignores replayed expired fixes and ones older than the current fix", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		const stale = position();
		act(() => success(stale));
		act(() => vi.advanceTimersByTime(1000));
		const newer = position();
		act(() => success(newer));
		act(() => success(stale));
		expect(result.current.timestamp).toBe(newer.timestamp);
		act(() => vi.advanceTimersByTime(MAX_LOCATION_AGE_MS));
		act(() => success(stale));
		expect(hasFreshLocation(result.current)).toBe(false);
		expect(result.current.loading).toBe(false);
	});

	it("accepts a fix whose GPS clock runs ahead of the system clock", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		act(() => success({ ...position(), timestamp: Date.now() + 2000 }));
		expect(hasFreshLocation(result.current)).toBe(true);
	});

	it("restarts the watch on return to the app, keeping a recent fix", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		act(() => success(position()));
		act(() => {
			document.dispatchEvent(new Event("visibilitychange"));
		});
		expect(clearWatch).toHaveBeenCalledWith(7);
		expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(2);
		expect(hasFreshLocation(result.current)).toBe(true);
	});

	it("allows retry after an error and ignores callbacks from the previous watch", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		const oldSuccess = success;
		const oldFailure = failure;
		act(() =>
			failure({ code: 3, message: "Timeout" } as GeolocationPositionError),
		);
		act(() => result.current.refreshLocation());
		expect(result.current.error).toBeNull();
		expect(result.current.loading).toBe(true);
		act(() => oldSuccess(position()));
		expect(hasFreshLocation(result.current)).toBe(false);
		act(() => success(position()));
		act(() =>
			oldFailure({
				code: 2,
				message: "Unavailable",
			} as GeolocationPositionError),
		);
		expect(hasFreshLocation(result.current)).toBe(true);
	});

	it("does not restart a stopped watch when its last fix expires", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		act(() => success(position()));
		act(() => result.current.stopWatching());
		act(() => vi.advanceTimersByTime(MAX_LOCATION_AGE_MS));
		expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(1);
		expect(result.current.isWatching).toBe(false);
	});

	it("checks age at the instant a pin is placed, even before the expiry timer fires", () => {
		const { result } = renderHook(() => useGeolocation({ autoStart: true }));
		act(() => success(position()));
		expect(
			hasFreshLocation(result.current, Date.now() + MAX_LOCATION_AGE_MS),
		).toBe(false);
	});

	it("cleans up watches started manually", () => {
		const { result, unmount } = renderHook(() => useGeolocation());
		expect(result.current.loading).toBe(false);
		act(() => result.current.startWatching());
		unmount();
		expect(clearWatch).toHaveBeenCalledWith(7);
	});

	it("uses updated options on the next watch without restarting an active one", () => {
		const { result, rerender } = renderHook(
			({ timeout }) => useGeolocation({ autoStart: true, timeout }),
			{ initialProps: { timeout: 1000 } },
		);
		rerender({ timeout: 5000 });
		expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(1);
		act(() => result.current.refreshLocation());
		expect(navigator.geolocation.watchPosition).toHaveBeenLastCalledWith(
			expect.any(Function),
			expect.any(Function),
			expect.objectContaining({ timeout: 5000 }),
		);
	});
});
