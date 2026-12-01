import React, { useEffect, useState } from 'react';
import { cleanDisplayName } from '../../utils/displayName';
import { backendAssetUrl } from '../../services/backendUrl';

export interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  alt?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'rounded';
  className?: string;
  title?: string;
  loading?: 'eager' | 'lazy';
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-14 h-14 sm:w-16 sm:h-16 text-lg',
};

function sanitizeAvatarUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return backendAssetUrl(trimmed);
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('data:image/') ||
    lower.startsWith('blob:')
  ) {
    return trimmed;
  }
  return null;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name,
  alt,
  size = 'md',
  shape = 'circle',
  className = '',
  title,
  loading,
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);
  const safeSrc = sanitizeAvatarUrl(src);

  useEffect(() => {
    setImgError(false);
  }, [safeSrc]);

  const cleanedName = cleanDisplayName(name || '') || 'H\u1ecdc vi\u00ean';
  const initials = cleanedName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'U';

  const shapeClass = shape === 'rounded' ? 'rounded-xl' : 'rounded-md';
  const sizeClass = SIZE_CLASSES[size];

  if (safeSrc && !imgError) {
    return (
      <img
        src={safeSrc}
        alt=""
        aria-label={alt || cleanedName}
        title={title || cleanedName}
        loading={loading}
        decoding="async"
        onClick={onClick}
        onError={() => setImgError(true)}
        className={`${sizeClass} ${shapeClass} object-cover shrink-0 overflow-hidden text-transparent border border-[#E7E5E4] dark:border-slate-700 bg-[#EEF2FF] dark:bg-slate-800 ${onClick ? 'cursor-pointer' : ''} ${className}`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt || cleanedName}
      title={title || cleanedName}
      onClick={onClick}
      className={`${sizeClass} ${shapeClass} shrink-0 overflow-hidden leading-none bg-[#EEF2FF] dark:bg-indigo-950/70 text-[#1E3A8A] dark:text-indigo-200 border border-[#E7E5E4] dark:border-indigo-800/70 font-bold flex items-center justify-center select-none ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {initials.slice(0, 2)}
    </div>
  );
};

export default UserAvatar;
