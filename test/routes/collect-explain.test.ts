import { expect, it, vi } from "vitest";
import { POST } from "../../src/routes/api/collect/explain/+server.ts";

vi.mock("#lib/server/guard.ts", () => ({ learner: () => ({ id: "learner" }) }));
vi.mock("#lib/server/notebook/notes.ts", () => ({ readingFor: vi.fn(), fileCollected: vi.fn(), refileCollected: vi.fn() }));
vi.mock("#lib/server/collect.ts", () => ({ collectSetup: vi.fn(), collectCaller: vi.fn() }));

it("rejects incomplete redo requests rather than explaining or filing them as fresh highlights", async () => {
	const id = crypto.randomUUID();
	for (const fields of [{ id: "bad", keep: "walk" }, { id, keep: " " }, { id }, { keep: "walk" }, { existing: ["We walk."] }]) {
		const body = JSON.stringify({ highlights: [{ n: 1, text: "walk", ...fields }] });
		const request = new Request("http://test", { method: "POST", body });
		await expect(POST({ request } as Parameters<typeof POST>[0])).rejects.toMatchObject({ status: 400 });
	}
});
