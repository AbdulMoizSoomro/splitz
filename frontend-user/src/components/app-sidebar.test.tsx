import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { AppSidebar } from "./app-sidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { authService } from "../features/auth/authService";

vi.mock("../features/auth/authService", () => ({
  authService: { logout: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const renderSidebar = () =>
  render(
    <MemoryRouter>
      <SidebarProvider>
        <AppSidebar />
      </SidebarProvider>
    </MemoryRouter>,
  );

describe("AppSidebar logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ends the session through the server", async () => {
    vi.mocked(authService.logout).mockResolvedValueOnce();

    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: /logout/i }));

    await waitFor(() => expect(authService.logout).toHaveBeenCalledTimes(1));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("tells the user when the server could not end the session", async () => {
    vi.mocked(authService.logout).mockRejectedValueOnce(new Error("Network Error"));

    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: /logout/i }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/could not log out/i)),
    );
  });
});
