import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// Centers what belongs to the current mode at the bottom of the map, next to the
// map controls. Around it, clicks and touches still reach the map.
export default function MapDock({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className="pointer-events-none absolute inset-x-0 bottom-10 flex justify-center pr-16 pl-2 sm:px-16">
			<div className={cn("pointer-events-auto", className)}>{children}</div>
		</div>
	);
}
