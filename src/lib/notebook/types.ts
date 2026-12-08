import type { Register } from "#lib/constants.ts";
import type { Face } from "#lib/review/faces.ts";
import type { QueueKind, RatingName } from "#lib/review/types.ts";

/* The notebook as the pages see it (server/notebook/notes.ts). */

/** Generated for a collected phrase; not a cap on examples the learner can keep or edit. */
export const COLLECT_EXAMPLES = 2;

/** An example: the sentence, its translation, the words in it that are the phrase (`span`) and where they begin (`at`). */
export type Example = { t: string; n?: string; span?: string; at?: number[] };

/** An entry as the notebook's list shows it. */
export type NoteRow = {
	id: string;
	phrase: string;
	from: "own" | "collected";
	/** Where it came from: the piece's title (with its page), or empty for something read. */
	where: string;
	whereHref?: string;
	/** Asked now (in today's queue). */
	due: boolean;
	/** Days until it is next asked, when not due. */
	next?: number;
	gloss: string;
};
/** Which entries the list shows. */
export type NoteFrom = "all" | NoteRow["from"];
/** A page of the list, and where the next one starts. */
export type NotebookPage = { rows: NoteRow[]; next?: string };
/** What other pages show of the notebook. */
export type NotebookGlance = { count: number; latest: string[] };

/** An entry on its own page. */
export type Note = NoteRow & {
	register?: Register;
	/** How it is used (own entries), or what makes it worth taking (collected ones). */
	usage?: string;
	examples?: Example[];
	/** Own: what the learner first wrote there, and the sentence as they settled it. Collected: the sentence it was read
	    in. `marked`: the words of that sentence that are the phrase (highlighted, or marked by the notes call). */
	before?: string;
	final?: string;
	sentence?: string;
	marked?: string;
	/** Where each piece of `marked` begins in its sentence (the same words may be there twice). */
	markedAt?: number[];
	/** How many times it has been reviewed, which picks the card review asks next (`faceAt`). */
	reps?: number;
	/** The card review asks next. */
	card?: Face;
};

/** What a rating would do: the label its button shows, and when the card comes back if it stays in the sitting. */
export type Outcome = { label: string; stays: boolean; inMs: number };
/** A card in a review sitting. */
export type ReviewCard = {
	face: Face;
	id: string;
	kind: "own" | "collected";
	where: string;
	why?: string;
	phrase: string;
	queue: QueueKind;
	outcomes: Record<RatingName, Outcome>;
	/** A learning card shown early: how long until it is due. */
	dueIn?: number;
};
/** What the shell shows of the reviews: how many are due, and the first two to recall. */
export type DueSummary = { count: number; first: { phrase: string; where: string }[] };
