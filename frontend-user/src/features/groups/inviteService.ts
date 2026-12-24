import { expenseApi } from "../../lib/axios";
import type { CreatedInvite, Group, GroupInvite, InvitePreview } from "../../types/group";

const inviteUrl = (token: string) => `/invites/${encodeURIComponent(token)}`;

export const inviteService = {
  /** The answer is the only time the server reveals the token; it keeps just a hash. */
  createInvite: async (groupId: number): Promise<CreatedInvite> =>
    (await expenseApi.post<CreatedInvite>(`/groups/${groupId}/invites`)).data,

  getLiveInvites: async (groupId: number): Promise<GroupInvite[]> =>
    (await expenseApi.get<GroupInvite[]>(`/groups/${groupId}/invites`)).data,

  turnOffInvites: async (groupId: number): Promise<void> => {
    await expenseApi.delete(`/groups/${groupId}/invites`);
  },

  /** Works without a session. */
  previewInvite: async (token: string): Promise<InvitePreview> =>
    (await expenseApi.get<InvitePreview>(inviteUrl(token))).data,

  acceptInvite: async (token: string): Promise<Group> =>
    (await expenseApi.post<Group>(`${inviteUrl(token)}/accept`)).data,
};
