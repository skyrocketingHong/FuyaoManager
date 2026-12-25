// next/image 的 Vite SPA 等价实现：仅覆盖本项目用到的
// width/height 与 fill 两种模式，unoptimized 语义下直接渲染 <img>。
import type { CSSProperties, ImgHTMLAttributes } from 'react';

type NextImageProps = {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  fill?: boolean;
  unoptimized?: boolean;
  priority?: boolean;
  loading?: 'eager' | 'lazy';
  className?: string;
  style?: CSSProperties;
  onError?: () => void;
} & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'width' | 'height' | 'onError'>;

export function Image({
  src,
  alt,
  width,
  height,
  fill,
  unoptimized: _unoptimized,
  priority,
  className,
  style,
  onError,
  loading,
  ...rest
}: NextImageProps) {
  const fillStyle: CSSProperties | undefined = fill
    ? { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', ...style }
    : style;
  return (
    <img
      src={src}
      alt={alt}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      className={className}
      style={fillStyle}
      loading={loading ?? (priority || fill ? 'eager' : undefined)}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      onError={onError ? () => onError() : undefined}
      {...rest}
    />
  );
}
