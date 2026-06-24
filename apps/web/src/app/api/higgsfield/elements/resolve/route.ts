import { NextResponse } from 'next/server';
import { resolveHiggsfieldElement } from '@templit/higgsfield';
import { getUserFromRequest } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { id?: string; label?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const id = body.id?.trim();
  const label = body.label?.trim();
  if (!id || !label) {
    return NextResponse.json({ error: 'id and label are required' }, { status: 400 });
  }

  try {
    const element = await resolveHiggsfieldElement(id, label);
    return NextResponse.json({ element });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
