import { words } from "#lib/text/words.ts";

/** Both collecting surfaces keep the sentences touched by the highlight (which can cross a sentence boundary). */
export function sourceOf(text: string, sentences: Intl.SegmentData[], from: number, to: number) {
	const first = sentences.find((s) => s.index + s.segment.length > from);
	const last = sentences.find((s) => s.index + s.segment.length >= to);
	const start = first?.index ?? from;
	const source = text.slice(start, last ? last.index + last.segment.length : to);
	return { sentence: source.trim(), at: from - start - (source.length - source.trimStart().length) };
}

/** Keep the old identity (the first 1000 units) if the mark fits. Otherwise store a verbatim window containing it,
 * with its offset rebased: reopening a reading and deduplicating its notes both rely on an exact substring. */
export function storedSource(sentence: string, mark: string, offset?: number) {
	const at = offset !== undefined && offset >= 0 && sentence.startsWith(mark, offset) ? offset : sentence.indexOf(mark);
	const limit = 1000;
	let from = at >= 0 && at + mark.length > limit ? Math.min(sentence.length - limit, at - Math.floor((limit - mark.length) / 2)) : 0;
	if (from > 0 && /[\uDC00-\uDFFF]/.test(sentence[from])) from++;
	let end = from + limit;
	if (end < sentence.length && /[\uDC00-\uDFFF]/.test(sentence[end])) end--;
	return { sentence: sentence.slice(from, end), at: at >= 0 ? at - from : undefined };
}

/** Presentation only. The sentence segmenter can treat an entire lowercase paragraph as one sentence. Prefer its
 * punctuation near the mark; for an unbroken run show a few whole words on either side. Never elide the mark. */
export function sourceExcerpt(text: string, mark: string, offset?: number) {
	if (!mark) return null;
	const at = offset !== undefined && offset >= 0 && text.startsWith(mark, offset) ? offset : text.indexOf(mark);
	if (at < 0) return null;
	let before = text.slice(0, at);
	let after = text.slice(at + mark.length);
	if (text.length > 240) {
		const stop = /[.!?](?:["'”’)]*)(?=\s)|[。！？]|\n/gu;
		const prev = [...before.matchAll(stop)].at(-1);
		const next = stop.exec(after);
		const left = before.slice(prev ? prev.index + prev[0].length : 0);
		const right = after.slice(0, next ? next.index + next[0].length : after.length);
		const start = left.length > 110 ? (words(left).find((w) => w.from >= left.length - 110)?.from ?? left.length) : 0;
		const end = right.length > 110 ? (words(right).findLast((w) => w.to <= 110)?.to ?? 0) : right.length;
		before = start ? `… ${left.slice(start)}` : left.trimStart();
		after = end < right.length ? `${right.slice(0, end)} …` : right.trimEnd();
	}
	return { before, part: mark, after, given: [] };
}
