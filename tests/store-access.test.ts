import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { assertStoreAccess, getAllowedStoreIds, StoreAccessDeniedError } from "@/lib/store-access";
import { makeStore, makeUser, grantAccess } from "./helpers";

describe("Module 3: store scoping", () => {
  it("only returns stores with an active grant", async () => {
    const user = await makeUser();
    const granted = await makeStore("Granted");
    const revoked = await makeStore("Revoked");
    const neverGranted = await makeStore("Never Granted");

    await grantAccess(user.id, granted.id);
    const revokedGrant = await grantAccess(user.id, revoked.id);
    await prisma.storeAccess.update({ where: { id: revokedGrant.id }, data: { active: false } });

    const allowed = await getAllowedStoreIds(user.id);
    expect(allowed).toContain(granted.id);
    expect(allowed).not.toContain(revoked.id);
    expect(allowed).not.toContain(neverGranted.id);
  });

  it("assertStoreAccess throws for a store the user cannot see", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await expect(assertStoreAccess(user.id, store.id)).rejects.toBeInstanceOf(StoreAccessDeniedError);
  });

  it("assertStoreAccess resolves once access is granted", async () => {
    const user = await makeUser();
    const store = await makeStore();
    await grantAccess(user.id, store.id);
    await expect(assertStoreAccess(user.id, store.id)).resolves.toBeUndefined();
  });
});
