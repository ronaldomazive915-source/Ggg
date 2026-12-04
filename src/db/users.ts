import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

const INITIAL_ADMIN_EMAIL = 'estefaniojoao6@gmail.com';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const existingCountRes = await db
      .select({ count: sql<number>`count(*)` })
      .from(users);
    const totalUsers = existingCountRes[0]?.count ?? 0;

    const shouldBeAdmin =
      email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase() ||
      totalUsers === 0;

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({
          email,
          displayName: displayName || existing[0].displayName || '',
          role:
            email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
              ? 'admin'
              : existing[0].role,
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || '',
        role: shouldBeAdmin ? 'admin' : 'user',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName || '',
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Falha ao sincronizar perfil do utilizador.', {
      cause: error,
    });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Falha ao obter perfil do utilizador.', { cause: error });
  }
}
