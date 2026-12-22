import { useCallback, useEffect, useRef, useState } from "react";

export type GeolocationState = {
	loading: boolean;
	accuracy: number | null;
	altitude: number | null;
	altitudeAccuracy: number | null;
	heading: number | null;
	latitude: number | null;
	longitude: number | null;
	speed: number | null;
	timestamp: number | null;
	error: GeolocationPositionError | null;
};

export type UseGeolocationResult = GeolocationState & {
	supported: boolean;
	isWatching: boolean;
	startWatching: () => void;
	stopWatching: () => void;
	refreshLocation: () => void;
};

type UseGeolocationConfig = {
	autoStart?: boolean;
};

/** A fix older than this is no longer trusted for placing pins. */
export const MAX_LOCATION_AGE_MS = 30_000;
/**
 * How often to look for a quiet watch. Must stay well below MAX_LOCATION_AGE_MS,
 * so that several attempts fit in before the last fix expires.
 */
export const LOCATION_REFRESH_MS = 8_000;

const PERMISSION_DENIED = 1;

export function hasFreshLocation(location: GeolocationState, now = Date.now()) {
	// A temporary error does not invalidate a recent fix; only its age does.
	return (
		location.error?.code !== PERMISSION_DENIED &&
		location.latitude != null &&
		location.longitude != null &&
		Number.isFinite(location.latitude) &&
		Number.isFinite(location.longitude) &&
		location.timestamp != null &&
		now - location.timestamp >= 0 &&
		now - location.timestamp < MAX_LOCATION_AGE_MS
	);
}

const initialState: GeolocationState = {
	loading: false,
	accuracy: null,
	altitude: null,
	altitudeAccuracy: null,
	heading: null,
	latitude: null,
	longitude: null,
	speed: null,
	timestamp: null,
	error: null,
};

export function useGeolocation(
	options?: PositionOptions & UseGeolocationConfig,
): UseGeolocationResult {
	const supported = typeof window !== "undefined" && "geolocation" in navigator;
	const [state, setState] = useState<GeolocationState>({
		...initialState,
		loading: supported && !!options?.autoStart,
	});
	const [isWatching, setIsWatching] = useState(false);
	const watchIdRef = useRef<number | null>(null);
	const watchGenerationRef = useRef(0);
	// Off until the watch first answers, so that nothing piles up behind an open
	// permission prompt, and after access was denied.
	const canPollRef = useRef(false);
	const optionsRef = useRef(options);
	useEffect(() => {
		optionsRef.current = options;
	}, [options]);
	const timestampRef = useRef<number | null>(null);
	useEffect(() => {
		timestampRef.current = state.timestamp;
	}, [state.timestamp]);

	const clearWatch = useCallback(() => {
		watchGenerationRef.current += 1;
		canPollRef.current = false;

		if (watchIdRef.current !== null) {
			navigator.geolocation.clearWatch(watchIdRef.current);
			watchIdRef.current = null;
		}
	}, []);

	const stopWatching = useCallback(() => {
		if (!supported) return;
		clearWatch();
		setIsWatching(false);
		setState(initialState);
	}, [clearWatch, supported]);

	/** Callbacks that go quiet once the watch they belong to is replaced. */
	const createHandlers = useCallback((generation: number) => {
		const onSuccess = (position: GeolocationPosition) => {
			if (generation !== watchGenerationRef.current) return;
			canPollRef.current = true;
			const now = Date.now();
			// The GPS clock can run slightly ahead of the system clock.
			const timestamp = Math.min(position.timestamp, now);

			setState((previous) => {
				const isExpired = now - timestamp >= MAX_LOCATION_AGE_MS;
				const isSuperseded =
					previous.timestamp != null &&
					previous.timestamp <= now &&
					timestamp < previous.timestamp;
				if (isExpired || isSuperseded) return { ...previous, loading: false };

				return {
					loading: false,
					accuracy: position.coords.accuracy,
					altitude: position.coords.altitude,
					altitudeAccuracy: position.coords.altitudeAccuracy,
					heading: position.coords.heading,
					latitude: position.coords.latitude,
					longitude: position.coords.longitude,
					speed: position.coords.speed,
					timestamp,
					error: null,
				};
			});
		};

		const onError = (error: GeolocationPositionError) => {
			if (generation !== watchGenerationRef.current) return;
			const denied = error.code === PERMISSION_DENIED;
			canPollRef.current = !denied;
			// Timeouts and short signal losses are normal: keep the last fix and let
			// it expire by age.
			setState((previous) => ({
				...(denied ? initialState : previous),
				loading: false,
				error,
			}));
		};

		return { onSuccess, onError };
	}, []);

	const startWatching = useCallback(() => {
		if (!supported || watchIdRef.current !== null) return;
		const { onSuccess, onError } = createHandlers(++watchGenerationRef.current);

		setState((previous) => ({ ...previous, loading: true, error: null }));
		watchIdRef.current = navigator.geolocation.watchPosition(
			onSuccess,
			onError,
			optionsRef.current,
		);
		setIsWatching(true);
	}, [createHandlers, supported]);

	/** Replaces the watch, keeping the last fix until a new one arrives. */
	const refreshLocation = useCallback(() => {
		if (!supported) return;
		clearWatch();
		startWatching();
	}, [clearWatch, startWatching, supported]);

	useEffect(() => {
		if (!supported || !options?.autoStart) {
			return stopWatching;
		}

		startWatching();
		return stopWatching;
	}, [options?.autoStart, startWatching, stopWatching, supported]);

	// A stationary device may never emit another watch update. Ask for a new fix
	// alongside the running watch, long before the current one expires.
	useEffect(() => {
		if (!supported || !isWatching) return;
		const timer = window.setInterval(() => {
			if (!canPollRef.current || document.hidden) return;
			const timestamp = timestampRef.current;
			const age = timestamp == null ? Infinity : Date.now() - timestamp;
			if (age >= 0 && age < LOCATION_REFRESH_MS) return;

			const { onSuccess, onError } = createHandlers(watchGenerationRef.current);
			navigator.geolocation.getCurrentPosition(onSuccess, onError, {
				...optionsRef.current,
				maximumAge: 0,
			});
		}, LOCATION_REFRESH_MS);
		return () => window.clearInterval(timer);
	}, [createHandlers, isWatching, supported]);

	// Browsers may suspend the watch in the background without resuming it.
	useEffect(() => {
		const onVisibilityChange = () => {
			if (!document.hidden && watchIdRef.current !== null) refreshLocation();
		};
		document.addEventListener("visibilitychange", onVisibilityChange);
		return () =>
			document.removeEventListener("visibilitychange", onVisibilityChange);
	}, [refreshLocation]);

	// Drop the fix once it is too old, whatever the platform is doing.
	useEffect(() => {
		if (state.timestamp == null) return;
		const timer = window.setTimeout(
			() =>
				setState((previous) => ({
					...initialState,
					error: previous.error,
					loading: previous.error == null,
				})),
			Math.max(0, state.timestamp + MAX_LOCATION_AGE_MS - Date.now()),
		);
		return () => window.clearTimeout(timer);
	}, [state.timestamp]);

	return {
		...state,
		supported,
		isWatching,
		startWatching,
		stopWatching,
		refreshLocation,
	};
}
