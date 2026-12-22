import { useEffect, useRef, useState } from "react";
import { api } from "../utils/api";
import { preparePhotoForUpload } from "../utils/imageUpload";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export const PlateAdder = ({
  uuid,
  currentPlate,
  completed = false,
  previousPlateDate,
  onPlateAdded,
}) => {
  const maxDateString = getTodayDateString();

  const [date, setDate] = useState(maxDateString);
  const [notes, setNotes] = useState("");
  const [img, setImg] = useState("");
  const [localPreviewUrl, setLocalPreviewUrl] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const fileInputRef = useRef(null);
  const uploadTokenRef = useRef(0);

  // Clean up object URLs to prevent memory leaks
  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const effectiveDate =
    previousPlateDate && date < previousPlateDate ? maxDateString : date;

  const clearPhoto = () => {
    uploadTokenRef.current += 1;
    setUploadingPhoto(false);
    setPhotoError("");
    setImg("");
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handlePhotoFile = async (file) => {
    if (!file || !uuid) return;

    setPhotoError("");
    setError("");
    setSuccessMsg("");

    const isImage =
      file.type.startsWith("image/") ||
      /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(file.name || "");
    if (!isImage) {
      setPhotoError("Please select an image file (JPG, PNG, WebP, GIF, or HEIC).");
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setPhotoError("Photo must be 10 MB or smaller.");
      return;
    }

    const token = uploadTokenRef.current + 1;
    uploadTokenRef.current = token;

    const preview = URL.createObjectURL(file);
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return preview;
    });
    setImg("");
    setUploadingPhoto(true);

    try {
      const preparedFile = await preparePhotoForUpload(file);
      if (uploadTokenRef.current !== token) return;

      const result = await api.uploadPlatePhoto(uuid, currentPlate, preparedFile);
      if (uploadTokenRef.current !== token) return;

      if (!result?.url) {
        throw new Error("Upload succeeded but no photo URL was returned.");
      }
      setImg(result.url);
    } catch (err) {
      if (uploadTokenRef.current !== token) return;
      setImg("");
      setLocalPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      setPhotoError(err.message || "Could not upload photo. Please try again.");
    } finally {
      if (uploadTokenRef.current === token) {
        setUploadingPhoto(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    }
  };

  const handleFileInputChange = (event) => {
    const file = event.target.files?.[0];
    if (file) {
      handlePhotoFile(file);
    }
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    if (uploadingPhoto || submitting) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      handlePhotoFile(file);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!uuid || completed || !currentPlate || uploadingPhoto) return;

    setError("");
    setSuccessMsg("");
    setSubmitting(true);

    try {
      const plateInfo = {
        plate_num: currentPlate,
        date: effectiveDate || maxDateString,
        notes: notes.trim(),
        img: img.trim(),
      };

      const data = await api.addPlate(uuid, plateInfo);
      setNotes("");
      clearPhoto();
      setSuccessMsg(`Plate ${data.plate_added?.plate_num || currentPlate} logged!`);
      if (onPlateAdded) {
        onPlateAdded(data.plate_added || plateInfo);
      }
    } catch (err) {
      setError(err.message || "Failed to log plate.");
    } finally {
      setSubmitting(false);
    }
  };

  if (completed) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <div className="text-3xl">🏆</div>
        <h3 className="mt-2 text-lg font-extrabold text-amber-900">
          You beat the Plate Game!
        </h3>
        <p className="mt-1 text-sm text-amber-800">
          Every license plate from 001 through 999 has been spotted and logged.
        </p>
      </div>
    );
  }

  const previewSrc = img || localPreviewUrl;

  return (
    <form
      onSubmit={handleSubmit}
      className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
    >
      <div>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">
              Log Plate Found
            </h2>
            <p className="text-xs text-slate-500">
              Record plate{" "}
              <span className="font-mono font-bold text-blue-700">
                {currentPlate}
              </span>{" "}
              to advance to the next number.
            </p>
          </div>
          <span className="plate-font shrink-0 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-sm font-black text-blue-900">
            #{currentPlate}
          </span>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            {successMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label
              htmlFor="plate_date"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Date Spotted
            </label>
            <input
              id="plate_date"
              type="date"
              value={effectiveDate}
              onChange={(e) => setDate(e.target.value)}
              max={maxDateString}
              min={previousPlateDate || undefined}
              required
              className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="plate_notes"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="plate_notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Red Civic on Hwy 401"
              className="mt-1 w-full min-w-0 rounded-lg border border-slate-300 px-3 py-2.5 text-base focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:py-2 sm:text-sm"
            />
          </div>
        </div>

        {/* Photo Upload Interface */}
        <div className="mt-3">
          <label
            htmlFor="plate_photo_file"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Plate Photo{" "}
            <span className="font-normal text-slate-400">(optional)</span>
          </label>

          <input
            ref={fileInputRef}
            id="plate_photo_file"
            type="file"
            accept="image/*"
            onChange={handleFileInputChange}
            className="sr-only"
          />

          {!previewSrc && !uploadingPhoto ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`mt-1 flex min-h-[76px] w-full items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 text-left transition ${
                isDragging
                  ? "border-blue-500 bg-blue-50/70"
                  : "border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/40"
              }`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 shadow-2xs ring-1 ring-slate-200">
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                  <circle cx="12" cy="13" r="3" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-700">
                  Take or upload a photo
                </span>
                <span className="block text-xs text-slate-400">
                  JPG, PNG, WebP, or HEIC up to 10 MB
                </span>
              </span>
            </button>
          ) : (
            <div className="mt-1 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                {previewSrc && (
                  <img
                    src={previewSrc}
                    alt={`Plate ${currentPlate} preview`}
                    className="h-full w-full object-cover"
                  />
                )}
                {uploadingPhoto && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900/45">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                {uploadingPhoto ? (
                  <>
                    <p className="text-xs font-bold text-blue-700">
                      Uploading photo...
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Saving to Firebase Storage
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        ✓ Photo ready
                      </span>
                      {img && (
                        <a
                          href={img}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold text-blue-600 hover:underline"
                        >
                          Open ↗
                        </a>
                      )}
                    </div>
                    {img && (
                      <p className="mt-1 truncate font-mono text-[11px] text-slate-400">
                        {img}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {!uploadingPhoto && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                  >
                    Replace
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearPhoto}
                  className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition"
                >
                  {uploadingPhoto ? "Cancel" : "Remove"}
                </button>
              </div>
            </div>
          )}

          {photoError && (
            <p className="mt-1.5 text-xs font-medium text-red-600">
              {photoError}
            </p>
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting || uploadingPhoto}
        className="mt-4 min-h-[48px] w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 transition sm:min-h-0 sm:py-2.5"
      >
        {uploadingPhoto
          ? "Uploading Photo..."
          : submitting
            ? "Logging Plate..."
            : `Log Plate ${currentPlate} Found`}
      </button>
    </form>
  );
};
