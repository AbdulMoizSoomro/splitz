export type GroupRole = "ADMIN" | "MEMBER";

export interface GroupMember {
  id: number;
  userId: number;
  role: GroupRole;
  joinedAt: string;
}

export interface Group {
  id: number;
  name: string;
  description?: string;
  createdBy: number;
  active: boolean;
  allowMembersToManageMembers: boolean;
  allowMembersToEditExpenses: boolean;
  createdAt: string;
  updatedAt: string;
  members: GroupMember[];
}

export interface CreateGroupRequest {
  name: string;
  description?: string;
  memberUserIds?: number[];
}

export interface CreatedInvite {
  token: string;
  expiresAt: string;
}

export interface GroupInvite {
  createdBy: number;
  expiresAt: string;
}

export interface InvitePreview {
  groupName: string;
  invitedBy: string | null;
  /** Set only when the visitor is in the group already. */
  joinedGroupId: number | null;
}

export interface AddMemberRequest {
  userId: number;
  role?: GroupRole;
}

export interface Balance {
  userId: number;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  balance: number;
}

export interface Debt {
  from: number;
  fromUsername?: string;
  to: number;
  toUsername?: string;
  amount: number;
}

export interface GroupBalanceResponse {
  groupId: number;
  balances: Balance[];
  simplifiedDebts: Debt[];
}
