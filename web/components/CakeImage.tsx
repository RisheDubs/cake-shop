"use client";

import { useState } from "react";
import CakeArt, { cakeBg } from "./CakeArt";

/**
 * Shows the cake photo (imageUrl from the API: a /images/<id>.jpg in public/ or a CloudFront URL)
 * on top of the illustrated SVG cake. The illustration is the placeholder while loading and the
 * fallback when the photo is missing or fails to load.
 */
export default function CakeImage({
  id,
  name,
  imageUrl,
  className = "",
  sizes,
  priority = false,
}: {
  id: string;
  name: string;
  imageUrl?: string | null;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const [state, setState] = useState<{ url: string | null | undefined; status: "loading" | "loaded" | "failed" }>({
    url: imageUrl,
    status: "loading",
  });
  // Reset when the URL changes (render-time state adjustment, no effect needed).
  if (state.url !== imageUrl) setState({ url: imageUrl, status: "loading" });

  const showImg = !!imageUrl && state.status !== "failed";

  return (
    <div className={`relative overflow-hidden ${className}`} style={{ backgroundColor: cakeBg(id, name) }}>
      <CakeArt
        id={id}
        name={name}
        title={showImg && state.status === "loaded" ? "" : `Illustration of ${name}`}
        className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${state.status === "loaded" ? "opacity-0" : "opacity-100"}`}
      />
      {showImg && (
        // eslint-disable-next-line @next/next/no-img-element -- static export: plain <img> with our own fallback
        <img
          src={imageUrl!}
          alt={`Photo of ${name}`}
          sizes={sizes}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setState({ url: imageUrl, status: "loaded" })}
          onError={() => setState({ url: imageUrl, status: "failed" })}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${state.status === "loaded" ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );
}
