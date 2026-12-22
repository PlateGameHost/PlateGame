import { useEffect } from "react";
import { LicensePlateBadge } from "./LicensePlateBadge";

export const PhotoLightbox = ({ plate, ownerName = "", onClose }) => {
  useEffect(() => {
    if (!plate) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [plate, onClose]);

  if (!plate) return null;

  const subtitleParts = [];
  if (ownerName) subtitleParts.push(ownerName);
  if (plate.date) subtitleParts.push(`Spotted on ${plate.date}`);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo for plate ${plate.plate_num}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <LicensePlateBadge plateNum={plate.plate_num} size="xs" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">
                Plate #{plate.plate_num}
              </p>
              {subtitleParts.length > 0 && (
                <p className="truncate text-xs text-slate-500">
                  {subtitleParts.join(" · ")}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-950 p-2 sm:p-4">
          <img
            src={plate.img}
            alt={`Spotted license plate ${plate.plate_num}`}
            className="max-h-[65dvh] w-auto max-w-full rounded-lg object-contain"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 sm:px-5">
          <p className="min-w-0 flex-1 text-xs text-slate-600 break-words">
            {plate.notes || "No notes logged for this plate."}
          </p>
          <a
            href={plate.img}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition"
          >
            Open Original ↗
          </a>
        </div>
      </div>
    </div>
  );
};
