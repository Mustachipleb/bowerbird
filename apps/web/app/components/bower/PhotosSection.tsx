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
    <section className="flex flex-col gap-4 rounded-lg border border-stone-200 bg-white p-5">
      <header>
        <h2 className="text-xl font-semibold text-stone-900">{t("bower.photos.title")}</h2>
        <p className="mt-1 text-sm text-stone-500">{t("bower.photos.intro")}</p>
      </header>

      {photosQuery.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("errors.generic")}
        </p>
      ) : null}

      {photos.length === 0 && !photosQuery.isError ? (
        <p className="text-sm text-stone-500">{t("bower.photos.empty")}</p>
      ) : null}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((photo, index) => (
          <li key={photo.id} className="flex flex-col gap-1.5">
            <img
              src={`/api/me/photos/${photo.id}`}
              alt={t("bower.photos.photoAlt", { number: index + 1 })}
              className="aspect-square w-full rounded-md border border-stone-200 object-cover"
            />
            <button
              type="button"
              onClick={() => deleteMutation.mutate(photo.id)}
              disabled={busy}
              className="self-start text-sm text-red-700 underline underline-offset-4 hover:text-red-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deleteMutation.isPending && deleteMutation.variables === photo.id
                ? t("bower.photos.removing")
                : t("bower.photos.delete")}
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 border-t border-stone-100 pt-4">
        <Field label={t("bower.photos.upload")} htmlFor="bower-photo-upload">
          <input
            ref={fileInput}
            id="bower-photo-upload"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="block w-full text-sm text-stone-700 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-800 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy || atCap}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file !== undefined) uploadMutation.mutate(file);
            }}
          />
        </Field>
        {uploadMutation.isPending ? (
          <p role="status" className="text-sm text-stone-500">
            {t("bower.photos.uploading")}
          </p>
        ) : null}
        {atCap ? (
          <p className="text-sm text-stone-500">
            {t("bower.photos.limitReached", { max: MAX_PHOTOS })}
          </p>
        ) : null}
        {uploadError !== undefined ? (
          <p role="alert" className="text-sm text-red-700">
            {uploadError}
          </p>
        ) : null}
        {deleteError !== undefined ? (
          <p role="alert" className="text-sm text-red-700">
            {deleteError}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export default PhotosSection;
