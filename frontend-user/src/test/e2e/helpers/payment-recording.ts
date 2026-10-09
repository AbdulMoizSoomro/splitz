import {
  test as base,
  expect,
  type APIRequestContext,
} from "@playwright/test";

const PASSWORD = "Password123!";

export interface Account {
  id: number;
  username: string;
  token: string;
}

export interface Scenario {
  payer: Account;
  payee: Account;
  groupA: number;
  groupB: number;
  payerOnlyGroup: number;
}

export function authorization(account: Account) {
  return { Authorization: `Bearer ${account.token}` };
}

async function register(request: APIRequestContext, username: string) {
  const registration = await request.post("/api/user/users", {
    data: {
      username,
      email: `${username}@example.com`,
      password: PASSWORD,
      firstName: username,
      lastName: "Atomic",
    },
  });
  expect(registration.status()).toBe(201);
  const user: { id: number } = await registration.json();
  const authentication = await request.post("/api/user/authenticate", {
    data: { username, password: PASSWORD },
  });
  expect(authentication.status()).toBe(200);
  const { token }: { token: string } = await authentication.json();
  return { id: user.id, username, token };
}

export const test = base.extend<{ scenario: Scenario }>({
  scenario: async ({ request }, provideScenario) => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const payer = await register(request, `payer_atomic_${suffix}`);
    const payee = await register(request, `payee_atomic_${suffix}`);

    async function createGroup(name: string, memberUserIds: number[]) {
      const response = await request.post("/api/expense/groups", {
        headers: authorization(payer),
        data: { name: `${name} ${suffix}`, memberUserIds },
      });
      expect(response.status()).toBe(201);
      const group: { id: number } = await response.json();
      return group.id;
    }

    const groupA = await createGroup("Atomic Dinner", [payee.id]);
    const groupB = await createGroup("Atomic Travel", [payee.id]);
    const payerOnlyGroup = await createGroup("Atomic Payer Only", []);
    await provideScenario({ payer, payee, groupA, groupB, payerOnlyGroup });
  },
});

export async function payments(request: APIRequestContext, { payer, payee }: Scenario) {
  const response = await request.get(
    `/api/expense/users/${payer.id}/friendships/${payee.id}/payments`,
    { headers: authorization(payer) },
  );
  expect(response.status()).toBe(200);
  return response.json();
}

