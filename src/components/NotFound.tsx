import { Link } from "@tanstack/react-router";

import { MessagePage } from "./message-page";
import { Button } from "./ui/button";

export function NotFound() {
	return (
		<MessagePage
			title="Nicht gefunden"
			text="Diese Seite oder Kampagne gibt es nicht."
		>
			<Button asChild>
				<Link to="/">Zu den Kampagnen</Link>
			</Button>
			<Button variant="outline" onClick={() => window.history.back()}>
				Zurück
			</Button>
		</MessagePage>
	);
}
