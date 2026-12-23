import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inviteService } from "../inviteService";
import { InviteLinkCard } from "./InviteLinkCard";

vi.mock("../inviteService");

const writeText = vi.fn();
const link = `${window.location.origin}/join/secret`;
const invite = { createdBy: 1, expiresAt: "2099-01-05T12:00:00Z" };

const renderCard = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <InviteLinkCard groupId={7} />
    </QueryClientProvider>,
  );
const press = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));

describe("InviteLinkCard", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
    vi.mocked(inviteService.getLiveInvites).mockResolvedValue([]);
    vi.mocked(inviteService.createInvite).mockResolvedValue({
      token: "secret",
      expiresAt: invite.expiresAt,
    });
    vi.mocked(inviteService.turnOffInvites).mockResolvedValue(undefined);
  });

  it("creates a link, copies it and keeps it on screen", async () => {
    renderCard();
    await press("Copy invite link");

    expect(await screen.findByLabelText("Invite link")).toHaveValue(link);
    expect(inviteService.createInvite).toHaveBeenCalledWith(7);
    expect(writeText).toHaveBeenCalledWith(link);

    // Copying again reuses the link instead of making another one.
    await press("Copy");
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(inviteService.createInvite).toHaveBeenCalledTimes(1);
  });

  it("leaves the link selected when the browser refuses to copy", async () => {
    writeText.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    renderCard();
    await press("Copy invite link");
    const field = await screen.findByLabelText<HTMLInputElement>("Invite link");

    await press("Copy");

    await waitFor(() => expect(field).toHaveFocus());
    expect(field.value.slice(field.selectionStart!, field.selectionEnd!)).toBe(link);
  });

  it("offers a way to turn links off only while some work", async () => {
    renderCard();
    await waitFor(() => expect(inviteService.getLiveInvites).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /turn off/i })).not.toBeInTheDocument();
  });

  it("turns every link off, including the one on screen", async () => {
    vi.mocked(inviteService.getLiveInvites).mockResolvedValue([invite, invite]);
    renderCard();
    await press("Copy invite link");
    await screen.findByLabelText("Invite link");
    expect(screen.getByText(/2 links work right now, until Jan 5, 2099/)).toBeInTheDocument();

    await press("Turn off all links");

    expect(await screen.findByRole("button", { name: "Copy invite link" })).toBeInTheDocument();
    expect(inviteService.turnOffInvites).toHaveBeenCalledWith(7);
    expect(screen.queryByText(/right now/)).not.toBeInTheDocument();
  });

  it("keeps showing links that could not be turned off", async () => {
    vi.mocked(inviteService.getLiveInvites).mockResolvedValue([invite]);
    vi.mocked(inviteService.turnOffInvites).mockRejectedValue(new Error("offline"));
    renderCard();
    await press("Copy invite link");
    await screen.findByLabelText("Invite link");

    await press("Turn off link");

    await waitFor(() => expect(screen.getByRole("button", { name: "Turn off link" })).toBeEnabled());
    expect(screen.getByLabelText("Invite link")).toHaveValue(link);
    expect(screen.getByText(/1 link works right now/)).toBeInTheDocument();
  });

  it("still lets links be turned off when it cannot tell whether any work", async () => {
    vi.mocked(inviteService.getLiveInvites).mockRejectedValue(new Error("offline"));
    renderCard();
    expect(await screen.findByText(/couldn't check/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn off all links" })).toBeInTheDocument();
  });
});
