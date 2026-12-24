import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { ACTION_NOUVEAUTES_VUES, VERSION_NOUVEAUTES } from "@/lib/nouveautes";

export const dynamic = "force-dynamic";

// POST : la personne a lu la pop-up « Nouvelle mise à jour ».
export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  const deja = await prisma.auditLog.findFirst({
    where: { userId: session.user.id, action: ACTION_NOUVEAUTES_VUES, cible: VERSION_NOUVEAUTES },
    select: { id: true },
  });
  if (!deja) await logAudit(session.user.id, ACTION_NOUVEAUTES_VUES, VERSION_NOUVEAUTES);
  return NextResponse.json({ ok: true });
}
