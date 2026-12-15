import { useEffect, useRef, useState, type DragEvent } from "react";
import { Alert, Spinner, btnDanger, btnQuiet, btnSecondary } from "./ui";
import {
  deleteVehiclePhoto,
  fetchVehicleGallery,
  reorderVehiclePhotos,
  setPrimaryVehiclePhoto,
  uploadVehiclePhoto,
} from "../lib/fleetApi";
import {
  MAX_PHOTOS_PER_VEHICLE,
  MAX_PHOTO_BYTES,
  RESIZE_ATTEMPTS,
  fitDimensions,
} from "../lib/photos";
import type { AgencyVehicle, VehicleGallery } from "../lib/types";
import { useLanguage } from "../i18n/LanguageContext";

/**
 * Agency photo gallery for one vehicle: upload (file picker or
 * drag-and-drop), set the catalogue (primary) photo, reorder and
 * delete. Photos are resized on a canvas in the browser (max
 * 1600px, WebP/JPEG quality steps) until they fit the API's
 * 600 KB stored cap; the API re-checks everything server-side.
 */

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(blob);
  });
}

function canvasBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Resize one image file to a data URI within the stored cap, or
 * null when even the smallest attempt stays too large.
 */
async function resizeToDataUri(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const attempt of RESIZE_ATTEMPTS) {
      const { width, height } = fitDimensions(
        bitmap.width,
        bitmap.height,
        attempt.maxDimension,
      );
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, width, height);
      // WebP first; browsers without WebP encoding fall back to JPEG
      // (toBlob then returns a PNG, which we detect and redo).
      let blob = await canvasBlob(canvas, "image/webp", attempt.quality);
      if (!blob || blob.type !== "image/webp") {
        blob = await canvasBlob(canvas, "image/jpeg", attempt.quality);
      }
      if (blob && blob.size <= MAX_PHOTO_BYTES) {
        return blobToDataUri(blob);
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export function VehicleGalleryManager({
  vehicle,
  onChanged,
}: {
  vehicle: AgencyVehicle;
  onChanged: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const [gallery, setGallery] = useState<VehicleGallery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchVehicleGallery(vehicle.id)
      .then((next) => {
        if (!cancelled) setGallery(next);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : t("client.actionError"),
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // t changes with the language; reloading the gallery then is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id]);

  const photos = gallery?.photos ?? [];
  const maxPhotos = gallery?.limits.max_photos ?? MAX_PHOTOS_PER_VEHICLE;
  const full = photos.length >= maxPhotos;

  async function applyGallery(next: VehicleGallery) {
    setGallery(next);
    await onChanged();
  }

  async function run(action: () => Promise<VehicleGallery>) {
    setBusy(true);
    setError(null);
    try {
      await applyGallery(await action());
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : t("client.actionError"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    const selected = [...files];
    if (selected.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      let current = gallery;
      for (const [index, file] of selected.entries()) {
        if (current && current.photos.length >= maxPhotos) {
          setError(t("fleet.photoLimit", { max: maxPhotos }));
          break;
        }
        setProgress(
          t("fleet.photoUploading", {
            current: index + 1,
            total: selected.length,
          }),
        );
        if (!ACCEPTED_TYPES.includes(file.type)) {
          setError(t("fleet.photoTypeError", { name: file.name }));
          continue;
        }
        let dataUri: string | null;
        try {
          dataUri = await resizeToDataUri(file);
        } catch {
          setError(t("fleet.photoReadError", { name: file.name }));
          continue;
        }
        if (!dataUri) {
          setError(t("fleet.photoTooBig", { name: file.name }));
          continue;
        }
        current = await uploadVehiclePhoto(vehicle.id, dataUri);
        setGallery(current);
      }
      await onChanged();
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : t("client.actionError"),
      );
    } finally {
      setProgress(null);
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!busy && !full) void uploadFiles(event.dataTransfer.files);
  }

  async function move(photoId: string, direction: -1 | 1) {
    const ids = photos.map((photo) => photo.id);
    const from = ids.indexOf(photoId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    await run(() => reorderVehiclePhotos(vehicle.id, ids));
  }

  return (
    <div>
      <h4 className="font-display text-lg font-extrabold tracking-tight text-heading">
        {t("fleet.photosTitle")}
      </h4>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {t("fleet.photosNote", { count: photos.length, max: maxPhotos })}
      </p>

      {error && (
        <div className="mt-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}

      {gallery === null ? (
        <div className="mt-3">
          <Spinner label={t("fleet.photosLoading")} />
        </div>
      ) : (
        <>
          {photos.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{t("fleet.photosEmpty")}</p>
          ) : (
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {photos.map((photo, index) => (
                <li
                  key={photo.id}
                  className="overflow-hidden rounded-xl border border-line bg-surface"
                >
                  <div className="relative">
                    <img
                      src={photo.url}
                      alt={t("fleet.photoAlt", {
                        brand: vehicle.brand,
                        model: vehicle.model,
                        number: index + 1,
                      })}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover"
                    />
                    {photo.is_primary && (
                      <span className="absolute left-2 top-2 rounded-full bg-navy px-2.5 py-1 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-amber">
                        {t("fleet.photoPrimary")}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 p-2">
                    {!photo.is_primary && (
                      <button
                        type="button"
                        disabled={busy}
                        className={`${btnQuiet} w-full text-sm`}
                        onClick={() =>
                          void run(() =>
                            setPrimaryVehiclePhoto(vehicle.id, photo.id),
                          )
                        }
                      >
                        {t("fleet.photoSetPrimary")}
                      </button>
                    )}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy || index === 0}
                        aria-label={t("fleet.photoMoveLeft", {
                          number: index + 1,
                        })}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink transition hover:bg-mist disabled:opacity-40"
                        onClick={() => void move(photo.id, -1)}
                      >
                        <span aria-hidden="true">←</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy || index === photos.length - 1}
                        aria-label={t("fleet.photoMoveRight", {
                          number: index + 1,
                        })}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink transition hover:bg-mist disabled:opacity-40"
                        onClick={() => void move(photo.id, 1)}
                      >
                        <span aria-hidden="true">→</span>
                      </button>
                      {confirmDeleteId === photo.id ? (
                        <span className="ml-auto flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            className={btnDanger}
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void run(() =>
                                deleteVehiclePhoto(vehicle.id, photo.id),
                              );
                            }}
                          >
                            {t("fleet.photoDeleteYes")}
                          </button>
                          <button
                            type="button"
                            className={btnQuiet}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            {t("fleet.keep")}
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          className={`${btnQuiet} ml-auto text-sm text-danger`}
                          onClick={() => setConfirmDeleteId(photo.id)}
                        >
                          {t("fleet.photoDelete")}
                        </button>
                      )}
                    </div>
                    {confirmDeleteId === photo.id && (
                      <p className="text-sm font-medium leading-relaxed text-danger">
                        {t("fleet.photoDeleteConfirm", {
                          brand: vehicle.brand,
                          model: vehicle.model,
                          plate: vehicle.plate_number,
                        })}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`mt-4 flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed px-4 py-4 ${
              dragging ? "border-amber bg-warning-bg" : "border-line"
            }`}
          >
            <p className="text-sm text-muted">{t("fleet.photoDrop")}</p>
            <button
              type="button"
              disabled={busy || full}
              className={btnSecondary}
              onClick={() => fileInput.current?.click()}
            >
              {progress ?? t("fleet.photoUpload")}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              aria-label={t("fleet.photoUpload")}
              onChange={(event) => {
                if (event.target.files) void uploadFiles(event.target.files);
              }}
            />
            {full && (
              <p className="text-sm font-medium text-ink">
                {t("fleet.photoLimit", { max: maxPhotos })}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
