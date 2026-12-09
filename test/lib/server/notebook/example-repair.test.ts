import { expect, it, vi } from "vitest";
import { noteFaces } from "#lib/review/faces.ts";
import { Caller } from "#lib/server/llm/caller.ts";
import { explain } from "#lib/server/notebook/collect.ts";

const send = vi.hoisted(() => vi.fn());
vi.mock("#lib/server/llm/transport.ts", async (original) => ({ ...(await original<typeof import("#lib/server/llm/transport.ts")>()), send }));
const d = {
	ai: new Caller({ route: { provider: "openrouter", model: "test", apiKey: "test" } }),
	lang: "en",
	native: "en",
	feedback: "native" as const,
	passage: "A passage.",
};
const reply = (v: unknown) => ({ text: JSON.stringify(v), usage: {}, ms: 1, costUsd: 0 });
const item = (n: number, phrase: string, examples: string[]) => ({ n, phrase, examples, meaning: phrase, register: "neutral", why: "" });

it("batches missing blanks across highlights, matches them back to individual examples and rotates through the pair", async () => {
	const pass = item(1, "get a free pass", ["She gets a free pass.", "I <m>got a free pass</m> at work."]);
	const walk = item(2, "walk", ["I walk there.", "He walks."]);
	send
		.mockReset()
		.mockResolvedValueOnce(reply({ items: [pass, walk] }))
		.mockResolvedValueOnce(
			reply({
				items: [
					{ n: 2, example: "They <m>walk</m>." },
					{ n: 1, example: "She <m>gets a free pass</m>." },
				],
			}),
		);
	const items = await explain(d, [
		{ n: 5, text: "get a free pass" },
		{ n: 7, text: "walk" },
	]);
	expect(send).toHaveBeenCalledTimes(2);
	const prompt = send.mock.calls[1][1][0].content;
	expect(prompt).not.toContain("I walk there.");
	expect(prompt).not.toContain("at work");
	expect(items[0].examples[0]).toEqual({ t: "She gets a free pass.", span: "gets a free pass", at: [4] });
	expect(items[1].examples[1]).toEqual({ t: "He walks." });
	expect(noteFaces({ kind: "collected", ...items[0] }).map((f) => f.answer)).toEqual(["gets a free pass", "got a free pass"]);
	expect(noteFaces({ kind: "collected", ...items[1] }).map((f) => f.answer)).toEqual(["walk"]);
});

it("rejects short, oversized or duplicate sets instead of quietly filing one effective example", async () => {
	const valid = item(1, "walk", ["We walk here.", "We used to walk home."]);
	for (const invalid of [["I walk."], ["I walk.", "I <m>walk</m>."], ["I walk.", "We walk together.", "They walk home."]]) {
		send
			.mockReset()
			.mockResolvedValueOnce(reply({ items: [{ ...valid, examples: invalid }] }))
			.mockResolvedValueOnce(reply({ items: [valid] }));
		const [result] = await explain(d, [{ n: 1, text: "walk" }]);
		expect(result.examples.map((e) => e.t)).toEqual(valid.examples);
		expect(send).toHaveBeenCalledTimes(2);
	}
});

it("explains the chosen scope, carrying its old example into a top-up and omitting equivalent menu choices", async () => {
	const keep = "café noir";
	const existing = ["Un café noir."];
	send.mockReset().mockResolvedValueOnce(
		reply({
			items: [
				{
					...item(1, " café noir ", ["Un <m>café noir</m>.", "Deux <m>cafés noirs</m>."]),
					scopes: ["CAFE\u0301  NOIR", "café"],
				},
			],
		}),
	);
	const [result] = await explain(d, [{ n: 7, text: "café", keep, existing }]);
	expect(result).toMatchObject({ n: 7, phrase: keep, scopes: ["café"] });
	const prompt = send.mock.calls[0][1][0].content;
	expect(prompt).toContain(`"${keep}"`);
	expect(prompt).toContain(JSON.stringify(existing));
});

it("a failed optional repair still files both original examples", async () => {
	send
		.mockReset()
		.mockResolvedValueOnce(reply({ items: [item(1, "take off", ["She took off.", "You take off now."])] }))
		.mockRejectedValueOnce(Error("offline"));
	const [result] = await explain(d, [{ n: 3, text: "take off" }]);
	expect(result.n).toBe(3);
	expect(result.examples.map((e) => e.t)).toEqual(["She took off.", "You take off now."]);
	expect(send).toHaveBeenCalledTimes(2);
});
