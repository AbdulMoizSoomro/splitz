import { test, expect, type Page } from "@playwright/test";
import { openGroupDetails, waitForGroupDetails } from "./helpers/navigation";

const PASSWORD = "Password123!";
const unique = () => `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

/** Fills in the register page that is open, then the login page it leads to. */
async function registerAndLogin(page: Page, username: string, firstName: string) {
  await page.locator("#firstName").fill(firstName);
  await page.locator("#lastName").fill("Tester");
  await page.locator("#username").fill(username);
  await page.locator("#email").fill(`${username}@example.com`);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Login" }).click();
}

/** Maya signs up, creates a group and gets its invite link from the empty group page. */
async function createGroupWithLink(page: Page, username: string, groupName: string) {
  await page.goto("/register");
  await registerAndLogin(page, username, "Maya");
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/groups");
  await page.getByRole("button", { name: "Create group" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#group-name").fill(groupName);
  await dialog.getByRole("button", { name: /create group/i }).click();
  await expect(dialog).not.toBeVisible();
  await openGroupDetails(page, groupName);

  await page.getByRole("button", { name: "Copy invite link" }).click();
  const link = await page.getByLabel("Invite link").inputValue();
  expect(link).toMatch(/\/join\/[\w-]{43}$/);
  return link;
}

test.describe("Invite links", () => {
  test("bring someone without an account into the group", async ({ browser }) => {
    const id = unique();
    const groupName = `Flat ${id}`;
    const maya = await (await browser.newContext()).newPage();
    const ben = await (await browser.newContext()).newPage();

    const link = await createGroupWithLink(maya, `maya_${id}`, groupName);

    // Ben learns who invited him to what before he has to sign up.
    await ben.goto(link);
    await expect(ben.getByRole("heading", { name: `Join ${groupName}` })).toBeVisible();
    await expect(ben.getByText("Maya Tester invited you")).toBeVisible();
    await ben.getByRole("link", { name: "Create an account" }).click();
    await registerAndLogin(ben, `ben_${id}`, "Ben");

    // Signing in brings him back to the invite, and joining still takes a click.
    await expect(ben.getByText(`@ben_${id}`)).toBeVisible();
    await ben.getByRole("button", { name: "Join group" }).click();
    await waitForGroupDetails(ben);
    await expect(ben.getByRole("heading", { name: groupName })).toBeVisible();

    await maya.goto(`${new URL(maya.url()).pathname}?tab=members`);
    await expect(maya.getByText("2 members")).toBeVisible();
    await expect(maya.getByText("Ben Tester")).toBeVisible();

    // The message with the link stays in the chat, so it has to keep leading him to the group.
    await ben.goto(link);
    await waitForGroupDetails(ben);

    // Once he is removed, the same message must not let him back in.
    await maya.getByLabel("Manage Ben Tester").click();
    await maya.getByRole("menuitem", { name: "Remove from group" }).click();
    await maya.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(maya.getByText("1 member", { exact: true })).toBeVisible();
    await ben.goto(link);
    await expect(
      ben.getByRole("heading", { name: "This invite link no longer works" }),
    ).toBeVisible();
  });

  test("stop working once they are turned off", async ({ browser }) => {
    const id = unique();
    const maya = await (await browser.newContext()).newPage();
    const ben = await (await browser.newContext()).newPage();
    const link = await createGroupWithLink(maya, `maya_${id}`, `Trip ${id}`);
    await ben.goto(link);
    await expect(ben.getByRole("heading", { name: `Join Trip ${id}` })).toBeVisible();

    await maya.getByRole("tab", { name: "Members" }).click();
    await expect(maya.getByText(/1 link works right now/)).toBeVisible();
    await maya.getByRole("button", { name: "Turn off link" }).click();
    await expect(maya.getByText(/right now/)).not.toBeVisible();

    await ben.reload();
    await expect(
      ben.getByRole("heading", { name: "This invite link no longer works" }),
    ).toBeVisible();
    await expect(ben.getByText(`Trip ${id}`)).not.toBeVisible();
  });
});
