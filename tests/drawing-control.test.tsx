// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@uidotdev/usehooks", () => ({ useMediaQuery: () => false }));

import { TooltipProvider } from "../src/components/ui/tooltip";
import DrawingControl from "../src/routes/campaigns/$campaignId/-components/drawing-control";
import { useAppStore } from "../src/store/app-store";

afterEach(cleanup);

function Control() {
	const mode = useAppStore((state) => state.mode);
	return mode.mode === "drawing" ? <DrawingControl tool={mode.tool} /> : null;
}
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const isPressed = (name: string) =>
	screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true";

it("switches tools and keeps the shape when picking a width", () => {
	useAppStore.setState({ mode: { mode: "drawing", tool: "pen" } });
	render(<Control />, { wrapper: TooltipProvider });
	for (const name of ["Kreis", "Fläche"]) {
		press(name);
		press("Strichstärke: Dünn");
		expect(isPressed(name)).toBe(true);
		expect(isPressed("Stift")).toBe(false);
	}
	expect(useAppStore.getState().penWidth).toBe(5);
	press("Radierer");
	expect(isPressed("Radierer")).toBe(true);
	expect(isPressed("Strichstärke: Dünn")).toBe(false);
	press("Strichstärke: Dick");
	expect(isPressed("Stift")).toBe(true);
});
