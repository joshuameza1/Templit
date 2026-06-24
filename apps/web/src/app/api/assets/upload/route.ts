import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { getAdminClient, getUserFromRequest, getWorkspaceRole } from '@/lib/supabase/server';
import {
  ALLOWED_UPLOAD_MIMES,
  extensionForMime,
  mediaKindFromMime,
  RUN_ASSETS_BUCKET,
  sanitizeUploadFilename,
  UPLOAD_MAX_BYTES,
} from '@/lib/assets/storage';

export const runtime = 'nodejs';

async function ensureRunAssetsBucket(admin: ReturnType<typeof getAdminClient>): Promise<void> {
  const { data: buckets, error: listError } = await admin.storage.listBuckets();
  if (listError) throw new Error(`Storage list failed: ${listError.message}`);
  if (buckets?.some((b) => b.id === RUN_ASSETS_BUCKET)) return;

  const { error: createError } = await admin.storage.createBucket(RUN_ASSETS_BUCKET, {
    public: true,
    fileSizeLimit: UPLOAD_MAX_BYTES,
    allowedMimeTypes: [...ALLOWED_UPLOAD_MIMES],
  });
  if (createError && !/already exists/i.test(createError.message)) {
    throw new Error(`Storage bucket create failed: ${createError.message}`);
  }
}

export async function POST(req: Request) {
  const admin = getAdminClient();
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 });
  }

  const workspaceId = form.get('workspaceId');
  const file = form.get('file');

  if (typeof workspaceId !== 'string' || !workspaceId) {
    return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'file is required' }, { status: 400 });
  }

  const role = await getWorkspaceRole(admin, workspaceId, user.id);
  if (!role) return NextResponse.json({ error: 'Not a member of this workspace' }, { status: 403 });
  if (role === 'viewer') {
    return NextResponse.json({ error: 'Viewers cannot upload assets' }, { status: 403 });
  }

  const mime = file.type?.split(';')[0]?.trim().toLowerCase();
  if (!mime || !ALLOWED_UPLOAD_MIMES.has(mime)) {
    return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 });
  }

  if (file.size > UPLOAD_MAX_BYTES) {
    return NextResponse.json({ error: 'File exceeds 100 MB limit' }, { status: 400 });
  }

  const kind = mediaKindFromMime(mime);
  if (!kind) {
    return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 });
  }

  try {
    await ensureRunAssetsBucket(admin);

    const assetId = randomUUID();
    const safeName = sanitizeUploadFilename(file.name);
    const ext = extensionForMime(mime);
    const path = `${workspaceId}/uploads/${assetId}/${safeName}.${ext}`;

    const buffer = Buffer.from(await file.arrayBuffer());
    const { error } = await admin.storage.from(RUN_ASSETS_BUCKET).upload(path, buffer, {
      contentType: mime,
      upsert: false,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const { data } = admin.storage.from(RUN_ASSETS_BUCKET).getPublicUrl(path);
    if (!data.publicUrl) {
      return NextResponse.json({ error: 'Storage did not return a public URL' }, { status: 500 });
    }

    return NextResponse.json({
      url: data.publicUrl,
      mime,
      fileName: file.name,
      fileSize: file.size,
      assetId,
      kind,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upload failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
