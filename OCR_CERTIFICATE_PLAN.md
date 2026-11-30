# Certificate OCR and duplicate detection plan

Status: proposal; implementation has not started.  
Date: November 30, 2026  
Target: `/applicant/documents`

## Goal

Improve extraction of numerical and text values from certificates, prevent identical certificates from being uploaded repeatedly, and flag likely duplicates such as rescanned or recompressed copies. Preserve legitimate certificate replacements and the existing document-review workflow.

## Current implementation

- `src/app/applicant/documents/ocr.ts` runs English Tesseract OCR in the browser. It renders every PDF page to an image before recognition, with a 30-page limit.
- Existing parsers attempt to extract training hours, transcript units, certificate type, CPD units, accreditation, issuer, recipient, activity, date, platform, signatory, and verification code.
- Extraction relies on text patterns and returns one overall OCR confidence score. Not every parsed field is persisted.
- `components/DocumentUploadForm.tsx` automatically fills supported fields from OCR results. It tracks OCR progress and errors, but those states are not currently displayed.
- `actions.ts` validates uploads, stores files, creates document records, and optionally synchronizes certificate details into a PDS draft.
- Uploads check version and replacement relationships. No file-hash or certificate-fingerprint duplicate detection was found in the inspected upload code, migrations, or generated types.

## Proposed OCR improvements

1. Extract embedded text from digital PDFs first. Run OCR on scanned pages or pages whose embedded text is insufficient. Preserve page boundaries and source information.
2. Improve image preparation for scanned documents, including orientation handling, suitable rendering resolution, and contrast adjustments where needed. Bound page size, memory, and processing time.
3. Extract values using their labels and surrounding context. Keep training/contact hours separate from CPD credits, academic units, dates, certificate numbers, and accreditation identifiers. Support decimals and written numbers without inventing missing values.
4. Separate activity dates from certificate issue dates when the document provides both. Preserve ambiguous date text for confirmation rather than guessing.
5. Record field-level evidence: extracted value, source text/page, extraction method, and whether confirmation is needed. Do not present a text-pattern match as independently measured OCR confidence.
6. Show processing progress, readable failure messages, and extracted fields beside the document preview. Applicants can correct values before submission; uncertain or conflicting values require attention. Manual entry remains available when OCR fails.
7. Preserve user edits when asynchronous OCR finishes, and cancel or ignore stale results after a file changes. Release PDF and OCR resources on failure or cancellation.

OCR results are suggestions, not proof of certificate authenticity. Document Reviewer verification remains authoritative. Recipient names and raw certificate text must not leak into anonymized evaluator or HR views.

## Proposed duplicate detection

### Exact-file duplicates

- Compute SHA-256 from the uploaded file bytes on the server. A browser-computed hash may support an early warning, but must not be trusted for enforcement.
- Compare against the applicant's existing certificate uploads. Identical bytes match even if the filename changes.
- Return a clear duplicate result and a link or reference to the applicant's existing document. Avoid revealing another applicant's records.
- Enforce uniqueness in the database as well as the upload action so concurrent requests cannot bypass the check.

### Likely duplicates

- Compare normalized certificate identifiers with their issuer. Certificate numbers alone may not be globally unique.
- When a reliable identifier is absent, compare recipient, activity/title, issuer, and event date or date range. Hours can support matching but must not determine identity alone.
- Optionally use normalized extracted-text similarity and perceptual image similarity to detect changed encodings, rescans, or small image edits. These are supporting signals, not proof.
- Missing fields must not create matches by themselves. A shared certificate template, logo, or event title is insufficient to reject an upload.
- Explain the matching evidence to the applicant/reviewer. Recommended behavior: block exact duplicates and flag likely duplicates for review rather than automatically rejecting them.

### Replacements and counting

- Integrate with the existing `replaces_document_id` workflow and verified-document restrictions.
- A corrected certificate scan should replace the appropriate prior version rather than become another independent training certificate.
- Review the existing scoring and training-hour aggregation before changing duplicate rules. Ensure one certificate's replacement chain cannot increase credited hours through repeated uploads.
- Resolve how identical-byte replacement attempts are handled before adding a uniqueness constraint. Recommended default: return the existing document instead of creating a redundant version.

## Upload and persistence design

1. Authenticate the applicant and validate the document type, file, and replacement authorization.
2. Compute the authoritative file hash and check exact duplicates before storage upload or PDS synchronization.
3. Evaluate available certificate matching evidence. Browser-provided OCR and edited metadata remain untrusted input and cannot establish authoritative certificate identity.
4. Reserve or insert the document identity through a database-enforced operation to prevent races. Finalize storage, document state, and any PDS synchronization with explicit cleanup/rollback handling on failure.
5. Return structured outcomes such as success, exact duplicate, suspected duplicate requiring confirmation, or processing failure. Map these to clear UI messages.

The database design should support a file hash, extraction status/version, bounded extraction evidence, and duplicate-review information. Choose exact columns, indexes, and transaction boundaries after inspecting the current schema, storage policies, triggers, and upload side effects. Regenerate database types after the migration.

Do not impose a new uniqueness constraint on historical uploads before assessing and resolving existing duplicates. Backfill hashes from private stored objects in batches, report unreadable files, and retain audit history. Do not automatically delete historical documents or change previously awarded scores.

## Open decisions

These decisions were not resolved in the discussion:

| Decision | Options | Recommended starting point |
|---|---|---|
| OCR engine | Improve existing browser OCR; use an external document/vision service; use a hybrid | Improve the existing local pipeline first, then evaluate accuracy on representative certificates before selecting an external service |
| Suspected duplicates | Block all suspected matches; allow submission with a reviewer warning | Block exact duplicates; flag uncertain matches for review |
| Matching scope | Within one applicant; across all applicants | Start within one applicant; any cross-applicant checks must be staff-only and prevent identity disclosure |

External processing requires a separate decision on provider, cost, credentials, retention, and permission to transmit certificate contents. Do not introduce it silently.

## Implementation sequence

- [ ] Confirm the open decisions and collect representative synthetic or authorized, appropriately redacted certificate samples.
- [ ] Split OCR recognition and field parsing into maintainable modules; improve PDF text extraction and scan fallback.
- [ ] Add extraction evidence, visible OCR progress/errors, and applicant correction controls.
- [ ] Design and migrate duplicate metadata, access rules, and concurrency enforcement.
- [ ] Add authoritative server hashing and structured duplicate outcomes before upload side effects.
- [ ] Add likely-duplicate matching and reviewer presentation using the approved policy.
- [ ] Audit replacement-chain scoring and prepare a non-destructive historical backfill.
- [ ] Validate the scenarios below and document observed accuracy and limitations.

## Verification and acceptance

- Digital PDFs, scanned PDFs, JPEG/PNG images, rotated pages, low-resolution scans, and mixed text/scanned PDFs.
- Numeric and written hours, decimal values, CPD credits versus training hours, multiple dates, missing fields, and conflicting totals.
- OCR failure, unsupported formats, page limits, cancellation, stale results, and preservation of manual edits.
- Identical files with different names; simultaneous uploads of the same file; retries after a failed upload.
- Recompressed or rescanned copies; different certificates using the same template; repeated events on different dates; identical certificate numbers from different issuers.
- Authorized replacements, verified-file restrictions, storage failures, PDS rollback, and no duplicate training-hour credit.
- Applicant isolation and reviewer access: no cross-applicant document details or identity fields exposed through duplicate messages, logs, or anonymized views.
- Historical backfill with existing duplicates and unavailable storage objects; no automatic deletion or silent score changes.
- Mobile upload/preview usability, keyboard access, clear progress/error states, and reviewer confirmation flows.

Acceptance requires server-enforced exact duplicate prevention, useful field suggestions with visible uncertainty, preserved replacement behavior, and documented results on representative samples. No OCR accuracy percentage is promised before measuring it.
