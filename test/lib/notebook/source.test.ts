import { expect, it } from "vitest";
import { sourceExcerpt, sourceOf, storedSource } from "#lib/notebook/source.ts";
import { noteFaces } from "#lib/review/faces.ts";

it("keeps a cross-sentence highlight and rebases long sources around the selected occurrence", () => {
	const raw = "One sentence. Another one.";
	const sentences = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(raw)];
	expect(sourceOf(raw, sentences, 4, 21)).toEqual({ sentence: raw, at: 4 });
	const mark = "take off";
	const long = `We take off ${"later ".repeat(250)}but they take off now.`;
	const { sentence, at } = storedSource(long, mark, long.lastIndexOf(mark));
	expect(sentence.length).toBeLessThanOrEqual(1000);
	expect(long.indexOf(sentence) + Number(at)).toBe(long.lastIndexOf(mark));
	expect(sentence.slice(at, Number(at) + mark.length)).toBe(mark);
	expect(storedSource(long, mark, 3)).toEqual({ sentence: long.slice(0, 1000), at: 3 });
});

it("the source and the fallback card use the same short context, anchored at the selected words", () => {
	const text = `${"they let it pass. ".repeat(20)}sometimes we get a free pass. but not always.`;
	const mark = "get a free pass";
	const excerpt = sourceExcerpt(text, mark);
	expect(excerpt).toMatchObject({ before: "sometimes we ", part: mark, after: "." });
	const [face] = noteFaces({ kind: "collected", phrase: mark, marked: mark, sentence: text });
	expect(face).toMatchObject({ text: "sometimes we get a free pass.", at: 13, answer: mark });
	const unbroken = `begin ${"more words ".repeat(35)}next ${mark} here ${"last words ".repeat(35)}end`;
	expect(sourceExcerpt(unbroken, mark)).toMatchObject({
		before: expect.stringMatching(/^… .{0,110}next $/),
		after: expect.stringMatching(/^ here .{0,110} …$/),
	});
});
