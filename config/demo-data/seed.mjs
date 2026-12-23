// Compose-only data migration. Use public APIs to preserve hashing, validation,
// activity history, and the transactional outbox used for replication.
import { setTimeout as delay } from "node:timers/promises";

const userUrl = process.env.USER_SERVICE_URL ?? "http://user-service:8080";
const expenseUrl = process.env.EXPENSE_SERVICE_URL ?? "http://expense-service:8081";
const password = "Password123!";
const groupName = "Splitz Demo";
const marker = "Splitz Compose demo data v2";
const completed = `${marker}: complete`;

async function send(base, path, { method = "GET", data, token } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(data === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    // Never log a response body: authentication errors may contain credentials.
    const error = new Error(`${method} ${path} returned HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

async function request(base, path, options) {
  const body = await (await send(base, path, options)).text();
  return body ? JSON.parse(body) : undefined;
}

// Login answers with no body: the JWT comes back only in the HttpOnly session
// cookie (ADR 0005). Read it there, then send it as a bearer token.
async function logIn(username) {
  const response = await send(userUrl, "/authenticate", {
    method: "POST", data: { username, password },
  });
  const cookie = response.headers.getSetCookie().find(item => item.startsWith("splitz_token="));
  if (!cookie) throw new Error("Login did not set the session cookie");
  return cookie.split(";")[0].slice("splitz_token=".length);
}

async function waitFor(description, probe) {
  const deadline = Date.now() + 300000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      if (await probe()) return;
    } catch (error) {
      lastError = error;
    }
    await delay(1000);
  }
  throw new Error(`Timed out waiting for ${description}`, { cause: lastError });
}

async function account(index) {
  const username = `yourusername${index}`;
  try {
    await request(userUrl, "/users", {
      method: "POST",
      data: {
        username, password, email: `${username}@example.com`,
        firstName: "Demo", lastName: `${index}`,
      },
    });
  } catch (error) {
    if (error.status !== 409) throw error;
    // A conflict may be an existing demo account. Authenticate it below; never
    // reset credentials or assume a conflicting email belongs to this username.
  }
  const token = await logIn(username);
  const user = await request(userUrl, "/users/me", { token });
  return { ...user, token };
}

async function connectFriends(first, second) {
  const path = `/users/${first.id}/friends`;
  const friends = await request(userUrl, path, { token: first.token });
  if (friends.some(friend => friend.id === second.id)) return;
  const incoming = await request(userUrl, `${path}/requests`, { token: first.token });
  let invitation = incoming.find(item => item.requesterId === second.id);
  if (invitation) {
    await request(userUrl, `${path}/${invitation.id}/accept`, {
      method: "PUT", token: first.token,
    });
    return;
  }
  const outgoing = await request(userUrl, `${path}/requests?direction=OUTGOING`, {
    token: first.token,
  });
  invitation = outgoing.find(item => item.addresseeId === second.id);
  invitation ??= await request(userUrl, `${path}?friendId=${second.id}`, {
    method: "POST", token: first.token,
  });
  await request(userUrl, `/users/${second.id}/friends/${invitation.id}/accept`, {
    method: "PUT", token: second.token,
  });
}

async function seedExpenses(group, samples, users, categories) {
  const expenses = await request(expenseUrl, `/groups/${group.id}/expenses`, { token: users[0].token });
  for (const { description, amount, payer, splitType, values, category } of samples) {
    if (expenses.some(item => item.description === description)) continue;
    await request(expenseUrl, `/groups/${group.id}/expenses`, {
      method: "POST", token: payer.token,
      data: {
        description, amount, paidBy: payer.id, currency: "EUR", splitType,
        categoryId: categories.find(item => item.name === category)?.id,
        expenseDate: "2026-01-15", notes: "Sample spending from the Compose demo migration.",
        splits: users.map((user, index) => ({ userId: user.id, splitValue: values[index] })),
      },
    });
  }
}

async function seedGroupPayment(group, payer, payee, amount, confirm) {
  const payments = await request(expenseUrl, `/groups/${group.id}/payments`, { token: payer.token });
  let payment = payments.find(item => item.payerId === payer.id
    && item.payeeId === payee.id && Number(item.amount) === amount);
  payment ??= await request(expenseUrl, `/groups/${group.id}/payments`, {
    method: "POST", token: payer.token,
    data: { payerId: payer.id, payeeId: payee.id, amount },
  });
  if (confirm && payment.status === "MARKED_PAID") {
    await request(expenseUrl, `/payments/${payment.id}/confirm`, {
      method: "PUT", token: payee.token,
    });
  }
}

async function seed() {
  await Promise.all([userUrl, expenseUrl].map(base => waitFor(base, async () => {
    const health = await request(base, "/actuator/health");
    return health.status === "UP";
  })));
  const users = [];
  for (const index of [1, 2, 3]) users.push(await account(index));
  const [owner, friend, temp] = users;
  const groups = await request(expenseUrl, "/groups", { token: owner.token });
  let group = groups.find(item => item.description?.startsWith("Splitz Compose demo data"));
  if (group?.description === completed) {
    console.log("Demo migration v2 already applied; keeping existing edits.");
    return;
  }
  if (!group) {
    group = await request(expenseUrl, "/groups", {
      method: "POST", token: owner.token,
      data: { name: groupName, description: marker,
        memberUserIds: [friend.id, temp.id] },
    });
  }
  await connectFriends(owner, friend);

  // Every split type, multiple payers, categories, dates, and rounding. The
  // resulting net debts keep user 3 as a Temp Friend of user 1.
  const categories = await request(expenseUrl, "/categories", { token: owner.token });
  const samples = [
    { description: "Dinner (equal)", amount: 120, payer: owner, splitType: "EQUAL",
      values: [null, null, null], category: "Food & Dining" },
    { description: "Groceries (exact)", amount: 75, payer: friend, splitType: "EXACT",
      values: [15, 25, 35], category: "Shopping" },
    { description: "Taxi (percentage)", amount: 50, payer: owner, splitType: "PERCENTAGE",
      values: [20, 30, 50], category: "Transport" },
    { description: "Movie tickets (shares)", amount: 90, payer: temp, splitType: "SHARES",
      values: [1, 2, 3], category: "Entertainment" },
    { description: "Utilities (adjustment)", amount: 120, payer: owner, splitType: "ADJUSTMENT",
      values: [-10, 0, 10], category: "Utilities" },
    { description: "Coffee (rounding)", amount: 10, payer: owner, splitType: "EQUAL",
      values: [null, null, null], category: "Food & Dining" },
  ];
  await seedExpenses(group, samples, users, categories);
  // Ordinary users create MARKED_PAID as payer or COMPLETED as payee;
  // PENDING requires an administrator recording someone else's payment.
  await seedGroupPayment(group, temp, owner, 10, true);
  await seedGroupPayment(group, friend, owner, 5, false);

  // A direct payment demonstrates the separate friend-to-friend activity stream.
  const directPath = `/users/${friend.id}/friendships/${owner.id}/payments`;
  const directPayments = await request(expenseUrl, directPath, { token: friend.token });
  if (!directPayments.some(item => item.type === "DIRECT" && item.payerId === friend.id
    && item.payeeId === owner.id && Number(item.amount) === 2)) {
    await request(expenseUrl, "/payments/direct", {
      method: "POST", token: friend.token,
      data: { payerId: friend.id, payeeId: owner.id, amount: 2 },
    });
  }

  const additionalGroup = async (name, description) => {
    const existing = groups.find(item => item.description === description);
    if (existing) return existing;
    return request(expenseUrl, "/groups", {
      method: "POST", token: owner.token,
      data: { name, description, memberUserIds: [friend.id, temp.id] },
    });
  };
  const trip = await additionalGroup("Weekend Trip", "Demo weekend with original, unsimplified debts.");
  await seedExpenses(trip, [
    { description: "Weekend accommodation", amount: 150, payer: temp, splitType: "EQUAL",
      values: [null, null, null], category: "Other" },
  ], users, categories);
  await request(expenseUrl, `/groups/${trip.id}/simplification-settings`, {
    method: "PUT", token: owner.token,
    data: { simplificationEnabled: false, simplificationScope: "INTRA_GROUP" },
  });

  const picnic = await additionalGroup("Settled Picnic", "Demo picnic with all group debts paid.");
  await seedExpenses(picnic, [
    { description: "Picnic lunch", amount: 90, payer: owner, splitType: "EQUAL",
      values: [null, null, null], category: "Food & Dining" },
  ], users, categories);
  await seedGroupPayment(picnic, friend, owner, 30, true);
  await seedGroupPayment(picnic, temp, owner, 30, true);

  await waitFor("the Temp Friend's replicated identity and outstanding debt", async () => {
    const peers = await request(expenseUrl, `/users/${owner.id}/counterparties`, { token: owner.token });
    return peers.some(peer => peer.userId === temp.id
      && peer.username === temp.username && Math.abs(Number(peer.balance)) > 0.01);
  });
  await request(expenseUrl, `/groups/${group.id}`, {
    method: "PUT", token: owner.token, data: { description: completed },
  });
  console.log("Demo migration v2 complete: three users, three groups, eight expenses and five payments.");
}

seed().catch(error => {
  console.error(error.message);
  if (error.cause) console.error(error.cause.message);
  process.exitCode = 1;
});
