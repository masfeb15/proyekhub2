// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const eq = vi.fn();
const update = vi.fn(() => ({ eq }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: () => ({ update }) }) }));
import { IssueList } from "./issue-list";

const issues = [{ note_id: 5, judul: "Pasokan pipa tertunda", prioritas: "tinggi", status: "terbuka", tanggal: "2026-11-20", umur_hari: 3 }];
beforeEach(() => { refresh.mockClear(); eq.mockReset(); update.mockClear(); });
afterEach(() => cleanup());

describe("IssueList", () => {
  it("menandai ditangani dan menyegarkan halaman", async () => {
    eq.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<IssueList issues={issues} canEdit />);
    await user.click(screen.getByRole("button", { name: "Tandai ditangani" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith({ status: "ditangani" });
    expect(eq).toHaveBeenCalledWith("id", 5);
  });
  it("galat izin ditampilkan dan halaman tidak disegarkan", async () => {
    eq.mockResolvedValue({ error: { code: "42501", message: "rls" } });
    const user = userEvent.setup();
    render(<IssueList issues={issues} canEdit />);
    await user.click(screen.getByRole("button", { name: "Selesai" }));
    expect(await screen.findByText(/tidak memiliki izin/)).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("tanpa hak ubah tidak ada tombol; kosong menampilkan pesan", () => {
    render(<IssueList issues={issues} canEdit={false} />);
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    render(<IssueList issues={[]} canEdit />);
    expect(screen.getByText("Tidak ada kendala terbuka.")).toBeTruthy();
  });
});
