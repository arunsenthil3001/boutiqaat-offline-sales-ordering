import { prisma } from "@/lib/prisma";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";

async function assertSuperuser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.isSuperuser) {
    throw new ForbiddenError("Only an administrator can manage store access grants");
  }
}

export async function listStoreAccessGrants(requestingUserId: string) {
  await assertSuperuser(requestingUserId);
  return prisma.storeAccess.findMany({
    include: { user: { select: { id: true, name: true, email: true } }, store: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function grantStoreAccess(
  requestingUserId: string,
  input: { userId: string; storeId: string; ticketReference: string }
) {
  await assertSuperuser(requestingUserId);
  if (!input.ticketReference.trim()) {
    throw new ValidationError("ticketReference is required to authorize store access");
  }
  return prisma.storeAccess.create({ data: input });
}

export async function revokeStoreAccess(requestingUserId: string, grantId: string) {
  await assertSuperuser(requestingUserId);
  const grant = await prisma.storeAccess.findUnique({ where: { id: grantId } });
  if (!grant) throw new NotFoundError("Store access grant not found");
  // Revoke by flipping active=false -- never delete, so the grant/revoke
  // history (and the ticket that authorized it) stays queryable.
  return prisma.storeAccess.update({ where: { id: grantId }, data: { active: false } });
}
