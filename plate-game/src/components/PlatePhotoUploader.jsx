import { useEffect, useRef, useState } from "react";
import { api } from "../utils/api";
import { preparePhotoForUpload } from "../utils/imageUpload";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const PlatePhotoUploader = ({
  uuid,
  plateNum,
  value = "",
  onChange,
  onUploadingChange,
  disabled = false,
  inputId = "plate_photo_file",
  label = "Plate Photo",
}) => {
  const [localPreviewUrl, setLocalPreviewUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef(null);
  const uploadTokenRef = useRef(0);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const setUploadingState = (next) => {
    setUploading(next);
    if (onUploadingChange) {
      onUploadingChange(next);
    }
  };

  const clearPhoto = () => {
    uploadTokenRef.current += 1;
    setUploadingState(false);
    setPhotoError("");
    setLocalPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    if (onChange) {
      onChange("");
    }
  };

  const handlePhotoFile = async (file) => {
    if (!file || !uuid || disabled) return;

    setPhotoError("");

    const isImage =
      file.type.startsWith("image/") ||
      /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(file.name || "");
    if (!isImage) {
      setPhotoError(
        "Please select an image file (JPG, PNG, WebP, GIF, or HEIC).",
      );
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
    setUploadingState(true);

    try {
      const preparedFile = await preparePhotoForUpload(file);
      if (uploadTokenRef.current !== token) return;

      const result = await api.uploadPlatePhoto(uuid, plateNum, preparedFile);
      if (uploadTokenRef.current !== token) return;

      if (!result?.url) {
        throw new Error("Could not upload photo. Please try again.");
      }
      if (onChange) {
        onChange(result.url);
      }
    } catch (err) {
      if (uploadTokenRef.current !== token) return;
      setLocalPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      setPhotoError(err.message || "Could not upload photo. Please try again.");
    } finally {
      if (uploadTokenRef.current === token) {
        setUploadingState(false);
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
    if (uploading || disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      handlePhotoFile(file);
    }
  };

  const previewSrc = uploading ? localPreviewUrl : value;

  return (
    <div>
      <label
        htmlFor={inputId}
        className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
      >
        {label} <span className="font-normal text-slate-400">(optional)</span>
      </label>

      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        accept="image/*"
        disabled={disabled}
        onChange={handleFileInputChange}
        className="sr-only"
      />

      {!previewSrc && !uploading ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mt-1 flex min-h-[76px] w-full items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 text-left transition disabled:opacity-50 ${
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
                alt={`Plate ${plateNum || ""} preview`}
                className="h-full w-full object-cover"
              />
            )}
            {uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-900/45">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {uploading ? (
              <>
                <p className="text-xs font-bold text-blue-700">
                  Uploading photo...
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Please wait a moment
                </p>
              </>
            ) : (
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                ✓ Photo attached
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!uploading && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition"
              >
                Replace
              </button>
            )}
            <button
              type="button"
              disabled={disabled && !uploading}
              onClick={clearPhoto}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 transition"
            >
              {uploading ? "Cancel" : "Remove"}
            </button>
          </div>
        </div>
      )}

      {photoError && (
        <p className="mt-1.5 text-xs font-medium text-red-600">{photoError}</p>
      )}
    </div>
  );
};
