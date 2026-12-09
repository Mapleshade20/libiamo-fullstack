import { describe, expect, it } from "vitest";
import { otherScopes } from "#lib/server/notebook/collect.ts";

describe("otherScopes", () => {
	it("offers each other way once, never the phrase kept, a few at most", () => {
		expect(
			otherScopes("backlash", [" Backlash", "face backlash for something", "", "face backlash for something", "backlash against something"]),
		).toEqual(["face backlash for something", "backlash against something"]);
		expect(otherScopes("x", ["a", "b", "c", "d", "e"])).toEqual(["a", "b", "c", "d"]);
	});
});
