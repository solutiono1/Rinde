/**
 * Time of day greeting, read from the viewer's own clock.
 *
 * `Date.prototype.getHours` returns the hour in the time zone the device is
 * set to, so somebody in Doha at 18:10 gets "Good evening" and somebody in
 * Maputo at 04:30 gets "Good morning" from the same build, with no server
 * call and no geolocation prompt. Pass a date only in tests.
 */
export function greetingFor(date: Date = new Date()) {
	const hour = date.getHours()
	if (hour < 12) return "Good morning"
	if (hour < 17) return "Good afternoon"
	return "Good evening"
}

/** "Good evening, Solution" or just "Good evening" when there is no name. */
export function greet(name: string, date: Date = new Date()) {
	const base = greetingFor(date)
	return name ? `${base}, ${name}` : base
}

/** The viewer's time zone, e.g. "Asia/Qatar". Used to say where that clock is. */
export function localZone() {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || ""
	} catch {
		return ""
	}
}

/** Short local clock, e.g. "6:10 pm". */
export function localTime(date: Date = new Date()) {
	return date
		.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
		.toLowerCase()
}
