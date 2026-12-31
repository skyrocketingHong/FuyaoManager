"use client";
import { Cpu } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SkeletonBody } from "./loadingSkeleton";
import { Image } from "./NextImage";
export function DeviceAvatar({
  model,
  size = 48,
  imageUrl,
  decorative = false,
  fallback,
}: {
  model: string;
  size?: number | "100%";
  /** 设备或组合档案的图片地址，编辑时也可传入本地上传预览。 */
  imageUrl?: string;
  decorative?: boolean;
  fallback?: ReactNode;
}) {
  const [failedImage, setFailedImage] = useState<string>();
  const iconSize = typeof size === "number" ? Math.round(size * 0.62) : "62%";
  return (
    <span className="device-avatar" style={{ width: size, height: size }}>
      {imageUrl && imageUrl !== failedImage ? (
        <AvatarImage key={imageUrl} src={imageUrl} alt={decorative ? "" : model || "设备图片"}
          onError={() => setFailedImage(imageUrl)} />
      ) : (
        fallback ?? <Cpu size={iconSize} aria-hidden="true" />
      )}
    </span>
  );
}

function AvatarImage({ src, alt, onError }: { src: string; alt: string; onError: () => void }) {
  const [ready, setReady] = useState(false);
  return <>
    {!ready && <SkeletonBody skeleton="avatar" />}
    <Image unoptimized loading="lazy" src={src} alt={alt} draggable={false}
      onLoad={() => setReady(true)} onError={onError} />
  </>;
}
