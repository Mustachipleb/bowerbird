import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { PHOTO_LIMITS } from "@bowerbird/contracts";

import { api } from "~/lib/api";
import { Field } from "~/components/ui/Field";

/**
 * Photo manager (M2, spec §4.1): a few good photos, not a gallery. Uploads
 * are re-encoded server-side — EXIF/GPS stripped before storage — and the
 * card says so, because it's a privacy promise members should be able to see.
 *
 * Owner-only in M2: the bytes are served through the authenticated photo
 * endpoint, which the <img> tags below use directly (same-origin, session
 * cookie included automatically).
 *
 * The cap and the size display come from the shared contracts
 * (PHOTO_LIMITS), the same numbers the API enforces (audit F4/F6).
 * Thumbnails are 3:4 portrait crops (docs/design.md §5) — the shape the
 * introductions card shows.
 */

const MAX_PHOTOS = PHOTO_LIMITS.maxPerMember;
const MAX_UPLOAD_MB = Math.round(PHOTO_LIMITS.maxUploadBytes / (1024 * 1024));

export function PhotosSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);

  const photosQuery = useQuery({ queryKey: ["photos"], queryFn: () => api.listPhotos() });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => api.uploadPhoto(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["photos"] });
    },
    // Whatever the outcome, clear the input so picking the same file again
    // re-fires onChange (audit F4).
    onSettled: () => {
      if (fileInput.current !== null) fileInput.current.value = "";
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deletePhoto(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["photos"] });
    },
  });

  const photos = photosQuery.data ?? [];
  const atCap = photos.length >= MAX_PHOTOS;
  const busy = uploadMutation.isPending || deleteMutation.isPending;

  // Any failure — API envelope, network error, unknown exception — gets the
  // localized message (audit F4: previously only ApiError showed anything,
  // so a fetch failure was silent).
  const uploadError = uploadMutation.isError
    ? t("bower.photos.uploadError", { mb: MAX_UPLOAD_MB })
    : undefined;
  const deleteError = deleteMutation.isError ? t("bower.photos.deleteError") : undefined;

  return (
    <section
      id="bower-photos"
      className="specimen-card flex flex-col gap-4 rounded-card p-5"
    >
      <header>
        <h2 className="font-serif text-h2 text-ink">{t("bower.photos.title")}</h2>
        <p className="mt-1 text-small text-ink-muted">{t("bower.photos.intro")}</p>
      </header>

      {photosQuery.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {t("errors.generic")}
        </p>
      ) : null}

      {photos.length === 0 && !photosQuery.isError ? (
        <p className="text-small text-ink-muted">{t("bower.photos.empty")}</p>
      ) : null}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((photo, index) => (
          <li key={photo.id} className="flex flex-col gap-1.5">
            {/* Archival mount (P6-4): the print sits on a panel mat with
                photo-corner ticks — the alt text stays on the image. */}
            <div className="photo-mat">
              <img
                src={`/api/me/photos/${photo.id}`}
                alt={t("bower.photos.photoAlt", { number: index + 1 })}
                className="aspect-3/4 w-full bg-panel object-cover"
              />
            </div>
            <button
              type="button"
              onClick={() => deleteMutation.mutate(photo.id)}
              disabled={busy}
              className="self-start text-small text-oxblood underline underline-offset-4 hover:text-oxblood-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deleteMutation.isPending && deleteMutation.variables === photo.id
                ? t("bower.photos.removing")
                : t("bower.photos.delete")}
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 border-t border-rule pt-4">
        <Field label={t("bower.photos.upload")} htmlFor="bower-photo-upload">
          <input
            ref={fileInput}
            id="bower-photo-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="block w-full text-small text-ink-muted file:mr-3 file:min-h-11 file:rounded-field file:border-0 file:bg-clay file:px-4 file:text-small file:font-medium file:text-white hover:file:bg-clay-hover disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy || atCap}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file !== undefined) uploadMutation.mutate(file);
            }}
          />
        </Field>
        {uploadMutation.isPending ? (
          <p role="status" className="text-small text-ink-muted">
            {t("bower.photos.uploading")}
          </p>
        ) : null}
        {atCap ? (
          <p className="text-small text-ink-muted">
            {t("bower.photos.limitReached", { max: MAX_PHOTOS })}
          </p>
        ) : null}
        {uploadError !== undefined ? (
          <p role="alert" className="text-small text-oxblood">
            {uploadError}
          </p>
        ) : null}
        {deleteError !== undefined ? (
          <p role="alert" className="text-small text-oxblood">
            {deleteError}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export default PhotosSection;