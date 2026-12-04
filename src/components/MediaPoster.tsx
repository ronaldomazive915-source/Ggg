import React, { useState } from 'react';
import { Film } from 'lucide-react';

interface MediaPosterProps {
  src?: string | null;
  alt: string;
  title: string;
  className?: string;
}

export const MediaPoster: React.FC<MediaPosterProps> = ({
  src,
  alt,
  title,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#161B26] via-[#10141C] to-[#0B0D11] p-4 text-center ${className}`}
      >
        <Film className="h-8 w-8 text-slate-600 mb-2" />
        <span className="text-xs font-medium text-slate-400 line-clamp-2">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
