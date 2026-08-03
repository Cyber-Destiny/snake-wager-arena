-- Private storage for identity documents (government ID + selfie).
--
-- Required before document verification will work: the browser uploads
-- directly to this bucket, and submitKycDocuments only records the resulting
-- object paths. Without the bucket the upload fails and nothing is submitted.
--
-- The bucket is private. Size and MIME limits are set here rather than only in
-- the client so they hold even if someone calls the storage API directly.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'kyc-documents',
  'kyc-documents',
  FALSE,
  8388608, -- 8 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
  SET public = FALSE,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Objects are keyed <user_id>/<filename>, and every policy below pivots on that
-- first path segment. The server enforces the same prefix when recording a
-- submission, so the two checks agree.

DROP POLICY IF EXISTS "kyc_documents_insert_own" ON storage.objects;
CREATE POLICY "kyc_documents_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'kyc-documents'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

-- A player may re-read what they uploaded, but nobody else's.
DROP POLICY IF EXISTS "kyc_documents_select_own" ON storage.objects;
CREATE POLICY "kyc_documents_select_own"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'kyc-documents'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

-- Reviewers need to see every submission.
DROP POLICY IF EXISTS "kyc_documents_select_admin" ON storage.objects;
CREATE POLICY "kyc_documents_select_admin"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'kyc-documents'
    AND public.has_role(auth.uid(), 'admin')
  );

-- Deliberately no UPDATE or DELETE policy for players: once a document is
-- submitted for review it must not be swapped or withdrawn behind the
-- reviewer's back. Admins act through the service role, which bypasses RLS.
