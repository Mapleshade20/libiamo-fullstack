// The stealing notebook (偷词本): the learner pastes something they read and highlights what they want to own. One call
// fills in every highlight at once: its meaning, register, usage and examples to practise it in.
import { z } from "zod";
import { REGISTERS } from "#lib/constants.ts";
import { COLLECT_EXAMPLES, type Example } from "#lib/notebook/types.ts";
import { exampleBlank, fixedPart, unmark } from "#lib/review/faces.ts";
import { type Caller, chat, chatJson, extractJson } from "#lib/server/llm/caller.ts";
import { LANG_NAMES } from "#lib/server/revision/draft.ts";

const NAME = LANG_NAMES as Record<string, string>;
/** `keep`: what to keep it as, chosen by the learner from the scopes offered (or the phrase kept, explained again). */
export type Highlight = { n: number; text: string; keep?: string; existing?: string[] };
export type CollectInput = { passage: string; lang: string; native: string; feedback: "native" | "target"; ai: Caller };

// Lenient where a model's slip should not cost the learner their highlight: a number as a string, a register named
// differently (it falls back to neutral).
const Item = z.object({
	n: z.coerce.number(),
	phrase: z.string().trim().min(1).max(120),
	meaning: z.string(),
	register: z
		.string()
		.transform((r) => ((REGISTERS as readonly string[]).includes(r.toLowerCase()) ? (r.toLowerCase() as (typeof REGISTERS)[number]) : "neutral")),
	why: z.string(),
	examples: z
		.array(
			z
				.string()
				.trim()
				.min(1)
				.max(1000)
				.transform((s): Example => {
					const { text: t, ...mark } = markedExample(s);
					return { t, ...mark };
				}),
		)
		.length(COLLECT_EXAMPLES)
		.refine((es) => es.every((e) => e.t.trim()) && new Set(es.map((e) => textKey(e.t))).size === es.length, "Give distinct, nonempty examples."),
	scopes: z.array(z.string()).optional().catch(undefined),
});
export type Explained = z.infer<typeof Item>;
export const textKey = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

/** The tutor's language: the learner's own, or the one they read in, as they chose. */
const tutorOf = (d: CollectInput) => NAME[d.feedback === "native" ? d.native : d.lang] ?? "English";

/**
 * Highlights are numbered 1..k in the prompt whatever the page calls them, and answers are matched back by that number
 * (or, failing it, by order): a model asked about one highlight numbered 3 tends to answer for "1". `retry` asks for a
 * fresh sample, since replies are cached and a retry would otherwise read the same reply again.
 */
export async function explain(d: CollectInput, given: Highlight[], retry = 0): Promise<Explained[]> {
	const highlights = given.map((h, i) => ({ ...h, n: i + 1 }));
	const T = NAME[d.lang] ?? d.lang;
	const F = tutorOf(d);
	const user = [
		`A learner of ${T} (their own language: ${NAME[d.native] ?? d.native}) is reading this and has highlighted parts they want to learn to use in their own writing.`,
		"",
		"<<<",
		d.passage,
		">>>",
		"",
		"Highlights:",
		...highlights.map((h) => `${h.n}. "${h.text}"${h.keep ? ` (keep it as: "${h.keep}")` : ""}`),
		"",
		`For each highlight, in order:`,
		...highlights
			.filter((h) => h.existing?.length)
			.map(
				(h) =>
					`For highlight ${h.n}, include these existing examples verbatim in their original order, adding only <m> tags. Fill the remaining places with new examples: ${JSON.stringify(h.existing)}`,
			),
		`- phrase: what the learner highlighted, in ${T}, as they would note it down: the highlighted words in their dictionary form (a verb uninflected, "someone", "something" or "one's" for the passage's own people and things, an article dropped where the words stand without it). The learner chose what to keep: extend it only where the highlighted words do not carry their meaning here on their own, to the rest of the idiom or phrasal verb they are part of ("the ice" in "broke the ice" → "break the ice"; "looking" in "looking into it" → "look into something"). Never add words that merely go well with it (a verb it is the object of, an adjective, what it is about): "criticism" in "faced harsh criticism" stays "criticism", "shiver" in "made me shiver" stays "shiver". Keep it short. Where a highlight says what to keep it as, phrase is exactly that.`,
		`- scopes: up to three other ways the learner might rather note it down, written as phrase is: the pattern it is used in ("face criticism for something"), the longer unit it is part of here, or the highlighted words alone where phrase reaches beyond them. Empty when there is no other sensible choice.`,
		`- meaning: in ${F}, what it means here, in a few words (not a dictionary list).`,
		"- register: neutral, casual, formal, slang, literary or technical.",
		`- why: in ${F}, one sentence on what makes it worth taking: the specific choice a learner of ${T} would not make on their own (contrast with the plainer way they would say it). Concrete; never just "more natural".`,
		`- examples: exactly ${COLLECT_EXAMPLES} short, natural sentences in ${T} using the expression in the same sense and register as in the passage. Use two different situations in which someone would actually use it: one related to the passage (not a copy), one illustrating another use in that same sense. For specialised or formal language, vary the situation within an appropriate setting (e.g. two different clauses of a contract); do not force it into casual conversation. Vary the sentence construction, not just the names. In each sentence mark the expression as inflected with <m>…</m>; mark its separated parts individually, excluding words that merely fill a slot.`,
		"Build a concrete situation first, then use the expression as a speaker would in it. A variable in the dictionary form (someone, something, one's, or their equivalents) describes a role, not words to copy. Give the slot a meaningful value: a concrete person or thing, or a pronoun whose referent the reader can identify from the example alone. For instance, 'stand by someone' → 'When the board threatened to fire Lina, her team stood by her.' Keep an indefinite word when it is fixed in the expression or the speaker genuinely means it. Don't tack on a paraphrase to explain an otherwise vague sentence.",
		`Reply with JSON only: {"items":[{"n":1,"phrase":"","scopes":[],"meaning":"","register":"neutral","why":"","examples":["...","..."]}]}`,
	].join("\n");
	const { value } = await chatJson([{ role: "user", content: user }], z.object({ items: z.array(Item) }), {
		ai: d.ai,
		effort: "low",
		tag: "collect/explain",
		sample: retry,
	});
	const explained = matchExplained(
		given,
		value.items.map((it) => ({ ...it, scopes: otherScopes(it.phrase, it.scopes ?? []) })),
	);
	await repairExampleMarks(d.ai, explained, retry);
	return explained;
}

/** A blank must survive storage and point at the actual words, not a stray opening tag. */
function markedExample(tagged: string): ReturnType<typeof unmark> {
	const m = unmark(tagged);
	const { span, at } = m;
	if (!span || !at) return { text: m.text };
	const pieces = span.split(/\s*…\s*/);
	if (
		span.length > 400 ||
		at.length > 8 ||
		pieces.length !== at.length ||
		/<\/?m>/.test(tagged.replace(/<m>(?:(?!<\/?m>).)+?<\/m>/gu, "")) ||
		!pieces.every((s, i) => s && m.text.startsWith(s, at[i]))
	)
		return { text: m.text };
	return m;
}

/** Optional enrichment, at collection time only. Repair all unblankable examples in one call. Never let a failed
 * repair lose a highlight, change the example they were given, or start another repair. */
async function repairExampleMarks(ai: Caller, items: Explained[], sample: number) {
	const missing = items.flatMap(({ phrase, examples }) =>
		examples.filter((e) => !exampleBlank(e, fixedPart(phrase))).map((example) => ({ phrase, example })),
	);
	if (!missing.length) return;
	const request = missing.map(({ phrase, example }, i) => ({ n: i + 1, phrase, example: example.t }));
	const prompt = [
		"Copy each example verbatim, adding <m> and </m> around the words that realise its phrase (as inflected).",
		"Mark separate parts separately, excluding slot fillers. If the phrase is absent, leave the example unchanged.",
		'Return only JSON: {"items":[{"n":1,"example":"..."}]}. Keep the given numbers.',
		JSON.stringify(request),
	].join("\n");
	try {
		const reply = await chat([{ role: "user", content: prompt }], { ai, effort: "low", tag: "collect/mark-example", sample });
		const result = z.object({ items: z.array(z.object({ n: z.number().int(), example: z.string() })) }).parse(extractJson(reply.text));
		for (const [i, { example }] of missing.entries()) {
			const matches = result.items.filter((r) => r.n === i + 1);
			if (matches.length !== 1) continue;
			const m = markedExample(matches[0].example);
			if (m.text !== example.t || !m.span || !m.at) continue;
			example.span = m.span;
			example.at = m.at;
		}
	} catch {
		// Still file the original explanation; review can fall back to its source excerpt.
	}
}

const MAX_SCOPES = 4;
/** The ways to keep a phrase offered beside it: each once (whatever its case), never the phrase itself, a few at most. */
export function otherScopes(phrase: string, scopes: string[]): string[] {
	const seen = new Set([textKey(phrase)]);
	const out: string[] = [];
	for (const s of scopes.map((x) => x.trim().slice(0, 120))) {
		const key = textKey(s);
		if (!key || seen.has(key)) continue;
		seen.add(key);
		out.push(s);
	}
	return out.slice(0, MAX_SCOPES);
}

/** The answers, under the page's own numbers: by the 1..k numbering the prompt used, else by order when counts agree. */
export function matchExplained(given: Highlight[], items: Explained[]): Explained[] {
	return given
		.map((h, i) => {
			const item = items.find((it) => it.n === i + 1) ?? (items.length === given.length ? items[i] : undefined);
			return item ? { ...item, n: h.n } : null;
		})
		.filter((x): x is Explained => !!x);
}

export type Turn = { q: string; a: string };
/** The learner's question about one phrase they kept, with what they asked before about it. */
export async function ask(d: CollectInput, phrase: string, history: Turn[], question: string): Promise<string> {
	const T = NAME[d.lang] ?? d.lang;
	const F = tutorOf(d);
	const system = `You are a ${T} tutor. A learner (their own language: ${NAME[d.native] ?? d.native}) kept the phrase "${phrase}" from something they read, and asks about it. Answer in ${F}, briefly (at most about 80 words), concretely and plainly, like a friend who knows ${T} well. Any ${T} examples stay in ${T}. If they ask for real examples, give two or three short, varied, natural ones. If you are not sure something is said, say so.\n\nWhat they read:\n<<<\n${d.passage.slice(0, 3000)}\n>>>`;
	const msgs = [
		{ role: "system" as const, content: system },
		...history.flatMap((t) => [
			{ role: "user" as const, content: t.q },
			{ role: "assistant" as const, content: t.a },
		]),
		{ role: "user" as const, content: question },
	];
	return (await chat(msgs, { ai: d.ai, effort: "low", tag: "collect/ask" })).text.trim();
}
