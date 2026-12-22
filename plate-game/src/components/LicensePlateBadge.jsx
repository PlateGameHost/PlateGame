/**
 * Stylized license plate badge displaying a 3-digit plate number (001-999).
 */
export const LicensePlateBadge = ({
  plateNum = "001",
  completed = false,
  size = "md",
  label = "",
}) => {
  const display = completed
    ? "999"
    : String(plateNum ?? "001").padStart(3, "0");
  const headerText = completed ? "COMPLETED" : label;

  const sizeStyles = {
    xs: {
      wrapper: "w-16 rounded-md border px-1.5 py-0.5",
      header: "hidden",
      text: "text-sm font-black",
      bolts: "hidden",
    },
    sm: {
      wrapper: "w-24 rounded-lg border-2 px-2 py-1.5",
      header: "text-[8px] font-bold tracking-[0.2em]",
      text: "text-xl font-black leading-tight",
      bolts: "h-1 w-1",
    },
    md: {
      wrapper: "w-24 sm:w-32 rounded-lg sm:rounded-xl border-2 px-2 py-2 sm:px-3 sm:py-2.5",
      header: "text-[8px] sm:text-[9px] font-bold tracking-[0.2em] sm:tracking-[0.22em]",
      text: "text-2xl sm:text-3xl font-black leading-tight",
      bolts: "h-1 w-1 sm:h-1.5 sm:w-1.5",
    },
    lg: {
      wrapper: "w-44 sm:w-52 rounded-2xl border-[3px] px-3.5 py-4 sm:px-4 sm:py-5",
      header: "text-[10px] sm:text-[11px] font-extrabold tracking-[0.24em] sm:tracking-[0.26em]",
      text: "text-4xl sm:text-5xl font-black leading-none",
      bolts: "h-1.5 w-1.5 sm:h-2 sm:w-2",
    },
  };

  const s = sizeStyles[size] || sizeStyles.md;

  const theme = completed
    ? {
        bg: "bg-gradient-to-b from-amber-50 via-amber-100 to-amber-200",
        border: "border-amber-600 shadow-amber-200/70",
        header: "text-amber-800",
        text: "text-amber-900",
        bolt: "bg-amber-600/50",
      }
    : {
        bg: "bg-gradient-to-b from-white via-slate-50 to-blue-50",
        border: "border-blue-800 shadow-blue-900/10",
        header: "text-blue-700",
        text: "text-blue-950",
        bolt: "bg-slate-400/70",
      };

  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center select-none shadow-sm ${theme.bg} ${theme.border} ${s.wrapper}`}
      aria-label={completed ? "All 999 plates completed" : `Plate ${display}`}
    >
      {/* Corner bolt holes */}
      <span
        className={`absolute top-1.5 left-1.5 rounded-full ${theme.bolt} ${s.bolts}`}
      />
      <span
        className={`absolute top-1.5 right-1.5 rounded-full ${theme.bolt} ${s.bolts}`}
      />
      <span
        className={`absolute bottom-1.5 left-1.5 rounded-full ${theme.bolt} ${s.bolts}`}
      />
      <span
        className={`absolute bottom-1.5 right-1.5 rounded-full ${theme.bolt} ${s.bolts}`}
      />

      {headerText && (
        <span className={`uppercase ${theme.header} ${s.header}`}>
          {headerText}
        </span>
      )}
      <span
        className={`plate-font ${theme.text} ${s.text} ${
          headerText && size === "lg" ? "mt-1" : ""
        }`}
      >
        {completed ? "999★" : display}
      </span>
    </div>
  );
};
