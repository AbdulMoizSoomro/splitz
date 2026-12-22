import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import UserSearch from "./UserSearch";
import api from "../../lib/axios";
import { useAuthStore } from "../../store/authStore";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

vi.mock("../../lib/axios");

describe("UserSearch", () => {
  it("does not offer to befriend yourself", async () => {
    // `/users/me` returns a number, although the store types the id as a string.
    useAuthStore.setState({ user: { id: 1 as unknown as string, username: "ana", email: "" } });
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({
        data: url.includes("/users/search")
          ? {
              content: [
                { id: 1, username: "ana", firstName: "Ana", lastName: "Roy" },
                { id: 2, username: "anabel", firstName: "Anabel", lastName: "Ito" },
              ],
            }
          : [],
      }),
    );
    render(
      <QueryClientProvider client={queryClient}>
        <UserSearch />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText(/search by name or email/i), {
      target: { value: "ana" },
    });

    expect(await screen.findByText("You")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /add friend/i })).toHaveLength(1);
  });

  it("renders search input", () => {
    render(
      <QueryClientProvider client={queryClient}>
        <UserSearch />
      </QueryClientProvider>,
    );
    expect(
      screen.getByPlaceholderText(/search by name or email/i),
    ).toBeInTheDocument();
  });

  it("updates input value on change", () => {
    render(
      <QueryClientProvider client={queryClient}>
        <UserSearch />
      </QueryClientProvider>,
    );
    const input = screen.getByPlaceholderText(
      /search by name or email/i,
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "john" } });
    expect(input.value).toBe("john");
  });
});
