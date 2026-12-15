import { useEffect, useState } from "react";
import { silhouetteKind } from "../lib/catalogue";
import { VehicleSilhouette } from "./VehicleSilhouette";

/**
 * Vehicle visual at a consistent 16/10 aspect everywhere (catalogue
 * card, detail page, fleet row): the primary photo when one exists
 * (seeded local file, agency URL or uploaded data URI), otherwise
 * the hand-drawn silhouette in the same frame. A dead photo link
 * must never break the card: any image error falls back to the
 * silhouette. `src` overrides the primary photo (detail gallery).
 */
export function VehiclePhoto({
  vehicle,
  src,
  className = "",
}: {
  vehicle: {
    brand: string;
    model: string;
    category_name: string | null;
    seats: number;
    photo_url: string | null;
  };
  src?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const photoSrc = src === undefined ? vehicle.photo_url : src;

  // A new URL deserves a new chance after an edit.
  useEffect(() => {
    setFailed(false);
  }, [photoSrc]);

  if (photoSrc && !failed) {
    return (
      <img
        src={photoSrc}
        alt={`${vehicle.brand} ${vehicle.model}`}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`aspect-[16/10] w-full object-cover ${className}`}
      />
    );
  }
  return (
    <div
      className={`flex aspect-[16/10] w-full items-center bg-mist px-4 ${className}`}
    >
      <VehicleSilhouette kind={silhouetteKind(vehicle)} className="h-auto w-full" />
    </div>
  );
}
