import { useState } from "react";
import { api } from "../utils/api";
import { PlatePhotoUploader } from "./PlatePhotoUploader";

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
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const effectiveDate =
    previousPlateDate && date < previousPlateDate ? maxDateString : date;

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
      setImg("");
      setSuccessMsg(
        `Plate ${data.plate_added?.plate_num || currentPlate} logged!`,
      );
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

        <div className="mt-3">
          <PlatePhotoUploader
            uuid={uuid}
            plateNum={currentPlate}
            value={img}
            onChange={setImg}
            onUploadingChange={setUploadingPhoto}
            disabled={submitting}
            inputId="plate_photo_file"
          />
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
