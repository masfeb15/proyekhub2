// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const eq = vi.fn();
const update = vi.fn(() => ({ eq }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: () => ({ update }) }) }));
import { AckButton } from "./ack-button";

beforeEach(() => { refresh.mockClear(); eq.mockReset(); update.mockClear(); });
afterEach(() => cleanup());

describe("AckButton", () => {
  it("menandai sudah dilihat dengan waktu sekarang lalu menyegarkan halaman", async () => {
    eq.mockResolvedValue({ error: null });
    render(<AckButton alertId={7} acked={false} />);
    await userEvent.click(screen.getByRole("button", { name: /Tandai sudah dilihat/ }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const arg = (update.mock.calls[0] as unknown as [{ diakui_pada: string }])[0];
    expect(Object.keys(arg)).toEqual(["diakui_pada"]);              // hanya kolom yang diizinkan
    expect(Number.isNaN(Date.parse(arg.diakui_pada))).toBe(false);
    expect(eq).toHaveBeenCalledWith("id", 7);
  });
  it("membatalkan tanda (mengirim null) bila sudah dilihat", async () => {
    eq.mockResolvedValue({ error: null });
    render(<AckButton alertId={7} acked />);
    await userEvent.click(screen.getByRole("button", { name: /Batalkan tanda/ }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ diakui_pada: null }));
  });
  it("galat izin ditampilkan dan halaman tidak disegarkan", async () => {
    eq.mockResolvedValue({ error: { code: "42501", message: "rls" } });
    render(<AckButton alertId={7} acked={false} />);
    await userEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Tidak berwenang.")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });
});
