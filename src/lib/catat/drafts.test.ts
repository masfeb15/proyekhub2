import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { deleteDraft, isMeaningful, listDrafts, loadDraft, noteKey, progressKey, saveDraft, type ProgressDraft } from "./drafts";
import { resetDbForTests } from "./idb";

beforeEach(() => {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  resetDbForTests();
});

const draft = (over: Partial<ProgressDraft> = {}): ProgressDraft => ({
  key: progressKey(7, "2026-11-23"), kind: "progres", projectId: 7, week: "2026-11-23",
  changes: { a: { percent: 60 } }, catatan: "", baseUpdatedAt: null, savedAt: "", ...over,
});

describe("draf di perangkat", () => {
  it("simpan, muat, dan hapus", async () => {
    await saveDraft(draft());
    const d = await loadDraft<ProgressDraft>(progressKey(7, "2026-11-23"));
    expect(d?.changes).toEqual({ a: { percent: 60 } });
    expect(d?.savedAt).not.toBe("");
    await deleteDraft(progressKey(7, "2026-11-23"));
    expect(await loadDraft(progressKey(7, "2026-11-23"))).toBeUndefined();
  });
  it("menimpa draf yang sama dan membedakan proyek/minggu", async () => {
    await saveDraft(draft());
    await saveDraft(draft({ changes: { a: { percent: 70 } } }));
    await saveDraft(draft({ key: progressKey(7, "2026-11-16"), week: "2026-11-16" }));
    await saveDraft({ key: noteKey(7, "kendala"), kind: "note", projectId: 7, jenis: "kendala", judul: "Pipa tertunda", isi: "", prioritas: "tinggi", savedAt: "" });
    const all = await listDrafts();
    expect(all).toHaveLength(3);
    expect((await loadDraft<ProgressDraft>(progressKey(7, "2026-11-23")))?.changes.a.percent).toBe(70);
  });
  it("isMeaningful", () => {
    expect(isMeaningful(draft({ changes: {}, catatan: "" }))).toBe(false);
    expect(isMeaningful(draft({ changes: {}, catatan: "ada hujan" }))).toBe(true);
    expect(isMeaningful(draft())).toBe(true);
  });
});
