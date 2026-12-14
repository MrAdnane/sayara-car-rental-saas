import { useEffect, useState } from "react";
import { silhouetteKind } from "../lib/catalogue";
import { VehicleSilhouette } from "./VehicleSilhouette";

/**
 * Vehicle visual: the agency's photo when a photo_url exists,
 * otherwise the hand-drawn silhouette. Photos are by URL only
 * (no upload yet), so a dead link must never break the card:
 * any image error falls back to the silhouette.
 */
export function VehiclePhoto({
  vehicle,
  className = "",
}: {
  vehicle: {
    brand: string;
    model: string;
    category_name: string | null;
    seats: number;
    photo_url: string | null;
  };
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  // A new URL deserves a new chance after an edit.
  useEffect(() => {
    setFailed(false);
  }, [vehicle.photo_url]);

  if (vehicle.photo_url && !failed) {
    return (
      <img
        src={vehicle.photo_url}
        alt={`${vehicle.brand} ${vehicle.model}`}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`aspect-[320/132] w-full object-cover ${className}`}
      />
    );
  }
  return (
    <VehicleSilhouette
      kind={silhouetteKind(vehicle)}
      className={`h-auto w-full ${className}`}
    />
  );
}
