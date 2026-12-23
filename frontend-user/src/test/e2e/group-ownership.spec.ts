import { test as base, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { waitForGroupDetails } from "./helpers/navigation";
import { AJAX_HEADERS, authenticate, waitForLoginPage } from "./helpers/session";

const PASSWORD = "Password123!";

interface Person {
  id: number;
  username: string;
  name: string;
  token: string;
}

/** Everything here is about what the group page allows, so the people and groups come from the API. */
const test = base.extend<{ owner: Person; member: Person; groupId: number }>({
  owner: async ({ request }, provide) => provide(await register(request, "Olga")),
  member: async ({ request }, provide) => provide(await register(request, "Mina")),
  groupId: async ({ request, owner, member }, provide) => {
    const res = await request.post("/api/expense/groups", {
      headers: bearer(owner),
      data: { name: `Flat ${owner.username}`, memberUserIds: [member.id] },
    });
    expect(res.ok(), "create group").toBeTruthy();
    await provide((await res.json()).id);
  },
});

const bearer = (person: Person) => ({ Authorization: `Bearer ${person.token}` });

async function register(request: APIRequestContext, firstName: string): Promise<Person> {
  const username = `${firstName.toLowerCase()}_${Date.now()}_${Math.floor(Math.random() * 1e5)}`;
  const res = await request.post("/api/user/users", {
    headers: AJAX_HEADERS,
    data: {
      username,
      password: PASSWORD,
      email: `${username}@example.com`,
      firstName,
      lastName: "Tester",
    },
  });
  expect(res.ok(), `register ${username}`).toBeTruthy();
  const { id } = await res.json();
  const token = await authenticate(request, username, PASSWORD);
  return { id, username, name: `${firstName} Tester`, token };
}

/** Signs in through the login page and opens the group's Members tab. */
async function openMembers(browser: Browser, person: Person, groupId: number): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await waitForLoginPage(page);
  await page.locator("#username").fill(person.username);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: /login/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto(`/groups/${groupId}?tab=members`);
  await waitForGroupDetails(page);
  return page;
}

const memberRow = (page: Page, name: string) =>
  page.locator(".divide-y > div").filter({ hasText: name });

test("an owner hands the group over in the leave dialog and is out", async ({
  browser,
  owner,
  member,
  groupId,
}) => {
  const page = await openMembers(browser, owner, groupId);
  await page.getByRole("button", { name: "Leave Group" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/choose who takes it over/i)).toBeVisible();
  const leave = dialog.getByRole("button", { name: "Transfer and leave" });
  await expect(leave).toBeDisabled();
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: member.name }).click();
  await leave.click();

  await expect(page).toHaveURL(/\/groups$/);
  await expect(page.getByText(`Flat ${owner.username}`)).toHaveCount(0);

  const memberPage = await openMembers(browser, member, groupId);
  await expect(memberRow(memberPage, "You").getByText("Owner", { exact: true })).toBeVisible();
  await expect(memberPage.getByText("Group Settings")).toBeVisible();
  await expect(memberPage.getByText("1 member", { exact: true })).toBeVisible();
});

test("an owner makes someone else the owner and stays on as an admin", async ({
  browser,
  owner,
  member,
  groupId,
}) => {
  const page = await openMembers(browser, owner, groupId);
  await page.getByLabel(`Manage ${member.name}`).click();
  await page.getByRole("menuitem", { name: "Make owner" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make owner" }).click();

  await expect(memberRow(page, member.name).getByText("Owner", { exact: true })).toBeVisible();
  await expect(memberRow(page, "You").getByText("Admin", { exact: true })).toBeVisible();
  await expect(page.getByLabel(`Manage ${member.name}`)).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Delete group" })).not.toBeVisible();

  // An ordinary leave from here on.
  await page.getByRole("button", { name: "Leave Group" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Leave Group" }).click();
  await expect(page).toHaveURL(/\/groups$/);
});

test("neither a member nor the group can go while money is open", async ({
  browser,
  request,
  owner,
  member,
  groupId,
}) => {
  const expense = await request.post(`/api/expense/groups/${groupId}/expenses`, {
    headers: bearer(owner),
    data: {
      description: "Rent",
      amount: 80,
      paidBy: owner.id,
      splitType: "EQUAL",
      splits: [{ userId: owner.id }, { userId: member.id }],
    },
  });
  expect(expense.ok()).toBeTruthy();

  const page = await openMembers(browser, owner, groupId);
  const dialog = page.getByRole("dialog");
  const askToRemove = async () => {
    await page.getByLabel(`Manage ${member.name}`).click();
    await page.getByRole("menuitem", { name: "Remove from group" }).click();
  };

  await askToRemove();
  await expect(dialog.getByText(/outstanding balance/i)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Delete group" }).click();
  await expect(dialog.getByText(/still owe each other/i)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete group" })).toBeDisabled();

  // The member says they paid: balances are zero, but the owner has not confirmed it yet.
  const payment = await request.post("/api/expense/payments", {
    headers: bearer(member),
    data: { groupId, payerId: member.id, payeeId: owner.id, amount: 40 },
  });
  expect(payment.ok()).toBeTruthy();
  await page.reload();
  await page.getByRole("button", { name: "Delete group" }).click();
  await expect(dialog.getByText(/waiting for confirmation/i)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete group" })).toBeDisabled();

  const { id } = await payment.json();
  await request.put(`/api/expense/payments/${id}/confirm`, { headers: bearer(owner) });
  await page.reload();
  await askToRemove();
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(memberRow(page, member.name)).toHaveCount(0);
  await expect(page.getByText("1 member", { exact: true })).toBeVisible();
});

test("an owner deletes a settled group for everyone", async ({ browser, owner, member, groupId }) => {
  const memberPage = await openMembers(browser, member, groupId);
  await expect(memberPage.getByRole("button", { name: "Delete group" })).not.toBeVisible();

  const page = await openMembers(browser, owner, groupId);
  await page.getByRole("button", { name: "Delete group" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete group" }).click();
  await expect(page).toHaveURL(/\/groups$/);
  await expect(page.getByText(`Flat ${owner.username}`)).toHaveCount(0);

  await memberPage.goto(`/groups/${groupId}`);
  await expect(memberPage.getByText("Group not found")).toBeVisible();
});
