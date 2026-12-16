import { textLang } from './ui.ts';
import { useEffect, useState } from 'react';
import { db } from '../db/db.ts';

/** Book cover from a remote URL or a local asset; falls back to a typeset cloth cover. */
export function Cover({
  cover,
  title,
  author,
  className = '',
}: {
  cover?: string;
  title: string;
  author?: string;
  className?: string;
}) {
  const [url, setUrl] = useState<string | undefined>(cover && /^https?:/.test(cover) ? cover : undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!cover || /^https?:/.test(cover)) return;
    let revoke: string | undefined;
    db.assets.get(cover).then((row) => {
      if (row) setUrl((revoke = URL.createObjectURL(row.blob)));
    });
    return () => {
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [cover]);
  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className={`aspect-[2/3] w-full rounded-sm object-cover shadow-md ${className}`}
      />
    );
  }
  // Deterministic cloth colour per title.
  const hues = ['#5b3a21', '#2f4a3a', '#3b2f5a', '#6a2a24', '#2a4560', '#5a4a1f'];
  const color = hues[[...title].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  return (
    <div
      className={`flex aspect-[2/3] w-full flex-col justify-between rounded-sm p-3 text-amber-50 shadow-md ${className}`}
      style={{ background: `linear-gradient(90deg, rgba(0,0,0,.25), transparent 8%), ${color}` }}
    >
      <div className="h-px bg-amber-200/40" />
      <div className="font-display text-sm leading-snug [overflow-wrap:anywhere]" lang={textLang(title)}>
        {title}
      </div>
      <div className="text-[10px] tracking-wider text-amber-100/70 uppercase" lang={textLang(author)}>
        {author}
      </div>
    </div>
  );
}
