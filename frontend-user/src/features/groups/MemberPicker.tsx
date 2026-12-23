import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Loader2, UserPlus, CheckCircle2 } from "lucide-react";
import api from "../../lib/axios";
import { friendService } from "../users/friendService";
import { useAuthStore } from "../../store/authStore";
import { useTempFriends } from "../../hooks/useTempFriends";
import type { User, PaginatedResponse } from "../../types/user";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PersonAvatar } from "@/components/person-avatar";

interface MemberPickerProps {
  selectedIds: number[];
  onToggle: (id: number) => void;
  excludeIds?: number[];
  placeholder?: string;
}

interface DisplayUser {
  id: number;
  firstName: string;
  lastName?: string;
  username: string;
  type: "friend" | "temp-friend" | "search-result" | "self";
}

const MemberPicker = ({
  selectedIds,
  onToggle,
  excludeIds = [],
  placeholder = "Search friends or users...",
}: MemberPickerProps) => {
  const [searchQuery, setSearchQuery] = useState("");
  const currentUser = useAuthStore((state) => state.user);
  const currentUserId = Number(currentUser?.id);

  // 1. Fetch Friends
  const { data: friends, isLoading: isLoadingFriends } = useQuery({
    queryKey: ["friends", currentUserId],
    queryFn: () => friendService.getFriends(currentUserId),
    enabled: !!currentUserId,
  });

  // 2. Fetch Temp Friends (shared groups with debt)
  const { tempFriends, isLoading: isLoadingTemp } = useTempFriends();

  // 3. Search Results
  const { data: searchResults, isLoading: isSearching } = useQuery({
    queryKey: ["users", "search", searchQuery],
    queryFn: async () => {
      if (searchQuery.length <= 2) return null;
      const response = await api.get<PaginatedResponse<User>>(
        `/users/search?query=${searchQuery}`,
      );
      return response.data;
    },
    enabled: searchQuery.length > 2,
  });

  const allDisplayUsers = useMemo(() => {
    const usersMap = new Map<number, DisplayUser>();

    // Add friends first
    (friends || []).forEach((f) => {
      if (f.id === currentUserId || excludeIds.includes(f.id)) return;
      usersMap.set(f.id, {
        id: f.id,
        firstName: f.firstName,
        lastName: f.lastName,
        username: f.username,
        type: "friend",
      });
    });

    // Add temp friends
    (tempFriends || []).forEach((tf) => {
      if (tf.userId === currentUserId || excludeIds.includes(tf.userId)) return;
      if (!usersMap.has(tf.userId)) {
        usersMap.set(tf.userId, {
          id: tf.userId,
          firstName: tf.firstName,
          lastName: tf.lastName,
          username: tf.username,
          type: "temp-friend",
        });
      }
    });

    // Add search results
    (searchResults?.content || []).forEach((u) => {
      if (u.id === currentUserId || excludeIds.includes(u.id)) return;
      if (!usersMap.has(u.id)) {
        usersMap.set(u.id, {
          id: u.id,
          firstName: u.firstName,
          lastName: u.lastName,
          username: u.username,
          type: "search-result",
        });
      }
    });

    // Convert map to array
    let users = Array.from(usersMap.values());

    if (searchQuery) {
      users = users.filter((u) => {
        const full = `${u.firstName} ${u.lastName} ${u.username}`.toLowerCase();
        return full.includes(searchQuery.toLowerCase());
      });
    }

    return users;
  }, [friends, tempFriends, searchResults, currentUserId, excludeIds, searchQuery]);

  const isLoading = isLoadingFriends || isLoadingTemp || (searchQuery.length > 2 && isSearching);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          aria-hidden
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          size={18}
        />
        <Input
          type="text"
          placeholder={placeholder}
          aria-label={placeholder}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10"
        />
      </div>

      <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="animate-spin text-brand" size={24} />
          </div>
        ) : allDisplayUsers.length > 0 ? (
          allDisplayUsers.map((user) => (
            <div
              key={user.id}
              role="checkbox"
              aria-checked={selectedIds.includes(user.id)}
              tabIndex={0}
              onClick={() => onToggle(user.id)}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  onToggle(user.id);
                }
              }}
              className={`flex cursor-pointer items-center justify-between rounded-md border p-2 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 ${
                selectedIds.includes(user.id)
                  ? "border-brand/40 bg-brand/10"
                  : "border-transparent hover:bg-muted"
              }`}
            >
              <div className="flex items-center gap-2 overflow-hidden">
                <PersonAvatar
                  name={`${user.firstName} ${user.lastName ?? ""}`}
                  className="size-8 text-xs"
                />
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-foreground">
                      {user.firstName} {user.lastName}
                    </span>
                    {user.type === "temp-friend" && (
                      <Badge variant="temp">Temp Friend</Badge>
                    )}
                    {user.type === "search-result" && (
                      <Badge variant="secondary">Not a friend yet</Badge>
                    )}
                  </div>
                  <span className="truncate text-sm text-muted-foreground">
                    @{user.username}
                  </span>
                </div>
              </div>
              {selectedIds.includes(user.id) ? (
                <CheckCircle2
                  size={18}
                  className="shrink-0 text-brand"
                />
              ) : (
                <UserPlus
                  size={18}
                  className="shrink-0 text-muted-foreground"
                />
              )}
            </div>
          ))
        ) : (
          <div className="text-center py-8">
            <p className="text-sm text-muted-foreground">
              {searchQuery
                ? `No users found for "${searchQuery}"`
                : "Type at least three letters to find people."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default MemberPicker;
