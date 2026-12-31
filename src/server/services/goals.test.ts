import { beforeAll, describe, expect, it } from "vitest";
import { percentOf } from "@/lib/money";
import { setupTestDb } from "../test/db";
import {
  addGoalDeposit,
  createGoal,
  deleteGoal,
  deleteGoalDeposit,
  getGoal,
  listGoalDeposits,
  listGoals,
  updateGoal,
} from "./goals";
import { ensureUserSetup } from "./settings";

let newUser: () => Promise<string>;
beforeAll(async () => {
  ({ newUser } = await setupTestDb());
});

async function user() {
  const userId = await newUser();
  await ensureUserSetup(userId, "en");
  return userId;
}

describe("saving goals", () => {
  it("adds deposits, takes withdrawals, never below zero", async () => {
    const userId = await user();
    const goal = await createGoal(userId, { name: "Moto", target: "1,200", currency: "USD", deadline: "2027-12-31" });
    expect(goal).toMatchObject({ target: "1200.00", saved: "0", deadline: "2027-12-31" });

    await addGoalDeposit(userId, goal.id, { kind: "deposit", amount: "300", date: "2027-01-05" });
    await addGoalDeposit(userId, goal.id, { kind: "deposit", amount: "150.50", date: "2027-02-05" });
    let g = await addGoalDeposit(userId, goal.id, { kind: "withdraw", amount: "50.50", date: "2027-02-10", note: "repair" });
    expect(g.saved).toBe("400.00");
    expect(percentOf(g.saved, g.target)).toBe(33);

    await expect(addGoalDeposit(userId, goal.id, { kind: "withdraw", amount: "400.01", date: "2027-02-11" })).rejects.toThrow("invalid");
    const deposits = await listGoalDeposits(userId, goal.id);
    expect(deposits.map((d) => [d.kind, d.amount])).toEqual([
      ["withdraw", "50.50"], ["deposit", "150.50"], ["deposit", "300.00"],
    ]);
    await deleteGoalDeposit(userId, deposits[0].id);
    g = await getGoal(userId, goal.id);
    expect(g.saved).toBe("450.50");
  });

  it("checks amounts in the goal's currency and keeps the currency once there is money", async () => {
    const userId = await user();
    const goal = await createGoal(userId, { name: "School", target: "2,000,000", currency: "KHR" });
    await expect(addGoalDeposit(userId, goal.id, { kind: "deposit", amount: "100.5", date: "2027-01-01" })).rejects.toThrow("invalid");
    await addGoalDeposit(userId, goal.id, { kind: "deposit", amount: "500000", date: "2027-01-01" });
    await expect(updateGoal(userId, goal.id, { name: "School", target: "500", currency: "USD" })).rejects.toThrow("invalid");
    expect((await updateGoal(userId, goal.id, { name: "University", target: "3000000", currency: "KHR" })).name).toBe("University");
    await expect(createGoal(userId, { name: "", target: "1", currency: "USD" })).rejects.toThrow("invalid");
    await expect(createGoal(userId, { name: "x", target: "0", currency: "USD" })).rejects.toThrow("invalid");
  });

  it("deletes a goal with its deposits", async () => {
    const userId = await user();
    const goal = await createGoal(userId, { name: "Trip", target: "100", currency: "USD" });
    await addGoalDeposit(userId, goal.id, { kind: "deposit", amount: "10", date: "2027-01-01" });
    await deleteGoal(userId, goal.id);
    expect(await listGoals(userId)).toEqual([]);
  });

  it("another user cannot see or change a goal", async () => {
    const a = await user();
    const b = await user();
    const goal = await createGoal(a, { name: "Secret", target: "100", currency: "USD" });
    await addGoalDeposit(a, goal.id, { kind: "deposit", amount: "10", date: "2027-01-01" });
    const [deposit] = await listGoalDeposits(a, goal.id);
    expect(await listGoals(b)).toEqual([]);
    await expect(getGoal(b, goal.id)).rejects.toThrow("not_found");
    await expect(listGoalDeposits(b, goal.id)).rejects.toThrow("not_found");
    await expect(addGoalDeposit(b, goal.id, { kind: "withdraw", amount: "10", date: "2027-01-01" })).rejects.toThrow("not_found");
    await expect(updateGoal(b, goal.id, { name: "x", target: "1", currency: "USD" })).rejects.toThrow("not_found");
    await expect(deleteGoalDeposit(b, deposit.id)).rejects.toThrow("not_found");
    await expect(deleteGoal(b, goal.id)).rejects.toThrow("not_found");
    expect((await getGoal(a, goal.id)).saved).toBe("10.00");
  });
});
