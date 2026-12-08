import { error } from "@sveltejs/kit";
import { z } from "zod";
import { LEARNABLE } from "#lib/constants.ts";
import { storedSource } from "#lib/notebook/source.ts";
import { COLLECT_EXAMPLES } from "#lib/notebook/types.ts";
import { collectCaller, collectSetup } from "#lib/server/collect.ts";
import { learner } from "#lib/server/guard.ts";
import { type Answer, keptAlive } from "#lib/server/kept-alive.ts";
import { stopOf } from "#lib/server/llm/transport.ts";
import { type CollectInput, explain, type Highlight } from "#lib/server/notebook/collect.ts";
import { fileCollected, readingFor, refileCollected } from "#lib/server/notebook/notes.ts";

/** A highlight in its sentence, and where in it it begins. `id`: the entry it is kept as, filled in again (as `keep`). */
type Marked = Highlight & { sentence: string; at?: number; id?: string };
const Redo = z.object({
	id: z.guid(),
	keep: z.string().trim().min(1).max(120),
	existing: z
		.array(z.string().max(1000))
		.max(COLLECT_EXAMPLES - 1)
		.optional(),
});

/* Fills in what the learner highlighted in something they read, and keeps each phrase in their notebook at once: the
   reading is kept with the first (its id comes back for the next), every phrase as an entry (their ids come back, so
   a mark undone or changed can take its entry away). A highlight naming its entry fills that entry in again, kept as
   the learner chose; one no longer kept comes back without its answer. */
export async function POST({ request }) {
	const u = learner();
	const b = await request.json();
	const hs: Marked[] = (Array.isArray(b.highlights) ? b.highlights : [])
		.slice(0, 12)
		.map((h: { n: unknown; text: unknown; sentence?: unknown; at?: unknown; id?: unknown; keep?: unknown; existing?: unknown }) => {
			if (!h || typeof h !== "object") error(400, "invalid highlight");
			const text = String(h.text ?? "").slice(0, 200);
			const redo = h.id !== undefined || h.keep !== undefined || h.existing !== undefined ? Redo.safeParse(h) : null;
			if (redo && !redo.success) error(400, "invalid highlight redo");
			return {
				n: Number(h.n),
				text,
				...storedSource(String(h.sentence ?? ""), text, Number.isInteger(h.at) ? Number(h.at) : undefined),
				...redo?.data,
			};
		});
	if (!hs.length) error(400, "nothing highlighted");
	const setup = collectSetup(b);
	if (!(LEARNABLE as readonly string[]).includes(setup.lang)) error(400, "unknown language");
	// The reading first (the page's, when it is theirs), so the call is recorded with it.
	const readingId = await readingFor(u.id, {
		id: z.guid().safeParse(b.readingId).data,
		text: setup.passage,
		language: setup.lang,
		place: typeof b.place === "string" ? b.place.slice(0, 40) : undefined,
	});
	const d: CollectInput = { ...setup, ai: await collectCaller(readingId) };
	// The answer is kept alive past Cloudflare's 100 seconds (server/kept-alive.ts).
	return keptAlive(fill(u, b, d, hs, readingId));
}

async function fill(u: ReturnType<typeof learner>, b: Record<string, unknown>, d: CollectInput, hs: Marked[], readingId: string): Promise<Answer> {
	const items = await explain(d, hs, Number(b.retry) || 0).catch((e) => e as Error);
	if (items instanceof Error) return { body: { error: items.message, code: stopOf(items) }, status: 502 };
	const tutorLanguage = d.feedback === "target" ? d.lang : d.native;
	const of = (n: number) => hs.find((h) => h.n === n);
	const fresh = items.filter((it) => !of(it.n)?.id);
	const kept = await fileCollected(
		u,
		{ id: readingId, text: d.passage, language: d.lang, tutorLanguage },
		fresh.map((it) => {
			const h = of(it.n);
			return { ...it, marked: h?.text ?? it.phrase, markedAt: h?.at === undefined ? undefined : [h.at], sentence: h?.sentence ?? "" };
		}),
	);
	const out = fresh.map((it, i) => ({ ...it, id: kept.ids[i] }));
	for (const it of items) {
		const h = of(it.n);
		if (!h?.id || h.keep !== it.phrase) continue;
		const id = h.id;
		const done = await refileCollected(u, { id: kept.readingId, tutorLanguage }, id, it, h.existing);
		if (done) out.push({ ...it, id, ...done });
	}
	return { body: { readingId: kept.readingId, items: out } };
}
