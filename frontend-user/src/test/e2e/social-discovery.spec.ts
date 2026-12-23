import { openGroupDetails } from "./helpers/navigation";
import { test, expect, type Page } from "@playwright/test";

const PASSWORD = "Password123!";

async function registerUser(
  page: Page,
  username: string,
  firstName: string,
  lastName: string,
) {
  await page.goto("/register");
  await page.locator('#firstName').fill(firstName);
  await page.locator('#lastName').fill(lastName);
  await page.locator('#username').fill(username);
  await page.locator('#email').fill(`${username}@example.com`);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole("button", { name: /register/i }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
}

async function loginUser(page: Page, username: string) {
  await page.goto("/login");
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole("button", { name: /login/i }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

/** Send a friend request from pageA to the given username. */
async function sendFriendRequest(pageA: Page, targetUsername: string) {
  await pageA.goto("/friends");
  await pageA.getByPlaceholder(/search by name or email/i).fill(targetUsername);
  await expect(pageA.getByText(`@${targetUsername}`)).toBeVisible({
    timeout: 10000,
  });
  await pageA.getByRole("button", { name: /add friend/i }).click();
  await expect(pageA.getByRole("button", { name: /pending/i })).toBeVisible({ timeout: 5000 });
}

/** Accept the first pending friend request from the given sender. */
async function acceptFriendRequest(pageB: Page, fromUsername: string) {
  await pageB.goto("/friends");
  await expect(pageB.getByText(`@${fromUsername}`)).toBeVisible({
    timeout: 10000,
  });
  await pageB.getByTitle("Accept").click();
  await expect(pageB.getByText(/no pending friend requests/i)).toBeVisible({
    timeout: 5000,
  });
}

/**
 * Owner creates a group that includes the specified friend (by display name in friend picker).
 * Returns the full URL of the group details page.
 */
async function createGroupWithMember(
  pageOwner: Page,
  groupName: string,
  friendDisplayFirstName: string,
): Promise<string> {
  await pageOwner.goto("/groups");
  await pageOwner
    .getByRole("button", { name: /create group/i })
    .first()
    .click();
  const modal = pageOwner.getByRole("dialog");
  await expect(modal).toBeVisible();
  await modal.locator('#group-name').fill(groupName);

  // Click the friend's name in the friend picker list
  const friendPicker = modal.locator(".max-h-48");
  const friendEntry = friendPicker.getByText(
    new RegExp(friendDisplayFirstName, "i"),
  );
  await expect(friendEntry.first()).toBeVisible({ timeout: 10000 });
  await friendEntry.first().click();

  await modal.getByRole("button", { name: /create group/i }).click();
  await expect(modal).not.toBeVisible({ timeout: 10000 });

  await expect(pageOwner.getByText(groupName)).toBeVisible({ timeout: 10000 });
  await openGroupDetails(pageOwner, groupName);
  await expect(pageOwner).toHaveURL(/\/groups\/\d+/, { timeout: 10000 });

  return pageOwner.url();
}

test.describe("[E2E] Social Discovery and Group Exit", () => {
  /**
   * AC#1: User joins a group with non-friends and verifies the 'Temp Friend' badge appears.
   */
  test("Temp Friend badge appears for non-friend group members", async ({
    browser,
  }) => {
    const ts = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const ownerName = `owner_temp_${ts}`;
    const nonFriendName = `nonfriend_temp_${ts}`;
    const memberName = `member_temp_${ts}`;

    const ctxOwner = await browser.newContext();
    const ctxMember = await browser.newContext();
    const pageOwner = await ctxOwner.newPage();
    const pageMember = await ctxMember.newPage();

    try {
      // 1. Register all three users: owner, a friend (member), and a non-friend
      await registerUser(pageOwner, ownerName, "Owner", "User");
      await registerUser(pageMember, memberName, "Member", "User");
      await registerUser(pageOwner, nonFriendName, "NonFriend", "User");

      // 2. Login owner and member
      await loginUser(pageOwner, ownerName);
      await loginUser(pageMember, memberName);

      // 3. Establish friendship: owner sends to member, member accepts
      await sendFriendRequest(pageOwner, memberName);
      await acceptFriendRequest(pageMember, ownerName);

      // 4. Owner creates group with the member (friend) only
      const groupName = `TempFriend Group ${ts}`;
      const groupUrl = await createGroupWithMember(
        pageOwner,
        groupName,
        "Member",
      );

      // 5. In GroupDetails, navigate to Members tab
      await pageOwner
        .getByRole("tab", { name: "Members", exact: true })
        .click();

      // 6. The member (who is a friend of owner) should show "Member" badge
      //    but NOT "Temp Friend" badge (they are friends)
      const membersCard = pageOwner.locator(".divide-y");
      await expect(
        membersCard.locator("span", { hasText: "Temp Friend" }),
      ).not.toBeVisible();

      // 7. Owner removes the member from friends via the friends page
      pageOwner.on("dialog", (dialog) => dialog.accept());
      await pageOwner.goto("/friends");
      await expect(pageOwner.getByText(`@${memberName}`)).toBeVisible({
        timeout: 10000,
      });
      // Remove Friend now lives inside each connection card's three-dot menu.
      await pageOwner.getByLabel("More options").first().click();
      await pageOwner.getByTitle("Remove Friend").click();
      // A non-friend stays listed only while there is a balance between them (CONTEXT.md, Temp
      // Friend). This group has no expenses, so the member drops off. Waiting for the empty list
      // also means the removal has finished before the next navigation.
      await expect(pageOwner.getByText(/no friends added yet/i)).toBeVisible();

      // 8. Navigate back to the group — member is now a non-friend → Temp Friend badge
      await pageOwner.goto(groupUrl);
      await expect(pageOwner).toHaveURL(/\/groups\/\d+/, { timeout: 10000 });

      // Navigate to Members tab
      await pageOwner
        .getByRole("tab", { name: "Members", exact: true })
        .click();

      // The member should now show the "Temp Friend" badge
      await expect(
        pageOwner.locator("span", { hasText: "Temp Friend" }),
      ).toBeVisible({ timeout: 10000 });
    } finally {
      await ctxOwner.close();
      await ctxMember.close();
    }
  });

  /**
   * AC#2: User with a non-zero balance attempts to leave the group and is blocked by the UI.
   */
  test("User with non-zero balance is blocked from leaving group", async ({
    browser,
  }) => {
    const ts = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const payerName = `payer_exit_${ts}`;
    const debtorName = `debtor_exit_${ts}`;

    const ctxPayer = await browser.newContext();
    const ctxDebtor = await browser.newContext();
    const pagePayer = await ctxPayer.newPage();
    const pageDebtor = await ctxDebtor.newPage();

    try {
      // 1. Register both users
      await registerUser(pagePayer, payerName, "Payer", "User");
      await registerUser(pageDebtor, debtorName, "Debtor", "User");

      // 2. Login both
      await loginUser(pagePayer, payerName);
      await loginUser(pageDebtor, debtorName);

      // 3. Make them friends: payer → debtor
      await sendFriendRequest(pagePayer, debtorName);
      await acceptFriendRequest(pageDebtor, payerName);

      // 4. Payer creates group with Debtor included
      const groupName = `Debt Group ${ts}`;
      const groupUrl = await createGroupWithMember(
        pagePayer,
        groupName,
        "Debtor",
      );

      // 5. Payer creates an expense (equal split): €20 → each owes €10
      await pagePayer.goto("/groups");
      const groupCard = pagePayer.locator(".bg-card", { hasText: groupName });
      await groupCard.getByRole("button", { name: /add expense/i }).click();

      const expenseModal = pagePayer.getByRole("dialog", {
        name: /add new expense/i,
      });
      await expect(expenseModal).toBeVisible();
      await expenseModal.locator('#description').fill("Dinner");
      await expenseModal.locator('#amount').fill("20.00");
      await expenseModal.getByRole("button", { name: /add expense/i }).click();
      await expect(expenseModal).not.toBeVisible({ timeout: 10000 });

      // 6. Debtor navigates to the group details
      await pageDebtor.goto(groupUrl);
      await expect(pageDebtor).toHaveURL(/\/groups\/\d+/, { timeout: 10000 });
      await expect(pageDebtor.getByRole('heading', { name: groupName })).toBeVisible();

      // Wait for balance data to load so the leave modal shows the correct warning
      await pageDebtor.waitForLoadState('networkidle');

      // 7. Debtor clicks "Leave Group" (in sidebar, always visible)
      await pageDebtor.getByRole("tab", { name: "Members" }).click();
      await pageDebtor.getByRole("button", { name: /leave group/i }).click();
      const leaveModal = pageDebtor.getByRole("dialog");
      await expect(leaveModal).toBeVisible();

      // 8. Verify the outstanding balance warning is shown.
      // The debtor owes €10 from the €20 equal-split expense, so leaving must be blocked.
      await expect(
        leaveModal.getByText(/you still owe €10\.00 here/i),
      ).toBeVisible({ timeout: 15000 });

      // 9. Verify the "Leave Group" confirm button is disabled
      const confirmLeaveBtn = leaveModal.getByRole("button", {
        name: /^leave group$/i,
      });
      await expect(confirmLeaveBtn).toBeDisabled();
    } finally {
      await ctxPayer.close();
      await ctxDebtor.close();
    }
  });

  /**
   * AC#3: Someone who is alone in a group gets out by deleting it. The server never lets an owner
   * leave; leaving with others in the group is covered by leave-group and group-ownership.
   */
  test("User who is alone in a group is pointed to deleting it", async ({ page }) => {
    const ts = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const username = `zero_exit_${ts}`;

    // 1. Register and login
    await registerUser(page, username, "Zero", "Exit");
    await loginUser(page, username);

    // 2. Create a group (solo, no expenses)
    await page.goto("/groups");
    await page
      .getByRole("button", { name: /create group/i })
      .first()
      .click();
    const modal = page.getByRole("dialog");
    const groupName = `Zero Balance Group ${ts}`;
    await modal.locator('#group-name').fill(groupName);
    await modal.getByRole("button", { name: /create group/i }).click();
    await expect(modal).not.toBeVisible({ timeout: 10000 });

    // 3. Navigate to group details
    await expect(page.getByText(groupName)).toBeVisible({ timeout: 10000 });
    await page.getByText(groupName).click();
    await expect(page).toHaveURL(/\/groups\/\d+/, { timeout: 10000 });

    // 4. Click "Leave Group"
    await page.getByRole("tab", { name: "Members" }).click();
    await page.getByRole("button", { name: /leave group/i }).click();
    const leaveModal = page.getByRole("dialog");
    await expect(leaveModal).toBeVisible();

    // 5. The dialog offers deletion instead, with its own confirmation
    await leaveModal.getByRole("button", { name: "Delete group" }).click();
    await expect(
      page.getByRole("heading", { name: `Delete ${groupName}?` }),
    ).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Delete group" }).click();

    // 6. Verify redirect and group is gone from list
    await expect(page).toHaveURL(/\/groups$/, { timeout: 10000 });
    await expect(page.getByText(groupName)).toHaveCount(0);
  });
});
