import React from 'react';
import {
  siDiscord,
  siFacebook,
  siInstagram,
  siMessenger,
  siReddit,
  siTelegram,
  siTiktok,
  siWhatsapp,
  siX,
  siYoutube,
  siZalo,
} from 'simple-icons';

const SHARE_URL = 'https://toeicratruong.top/';

interface SocialLink {
  id: string;
  label: string;
  href: string;
  icon: { path: string; hex: string };
}

const SOCIAL_LINKS: SocialLink[] = [
  { id: 'facebook', label: 'Chia sẻ lên Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SHARE_URL)}`, icon: siFacebook },
  { id: 'zalo', label: 'Chia sẻ lên Zalo', href: `https://zalo.me/share?u=${encodeURIComponent(SHARE_URL)}`, icon: siZalo },
  { id: 'x', label: 'Chia sẻ lên X', href: `https://x.com/intent/post?url=${encodeURIComponent(SHARE_URL)}&text=${encodeURIComponent('Luyện TOEIC theo mục tiêu với TOEIC Ra Trường AI')}`, icon: siX },
  { id: 'messenger', label: 'Chia sẻ qua Messenger', href: `https://www.facebook.com/dialog/send?link=${encodeURIComponent(SHARE_URL)}&app_id=87741124305&redirect_uri=${encodeURIComponent(SHARE_URL)}`, icon: siMessenger },
  { id: 'tiktok', label: 'Mở TikTok TOEIC', href: 'https://www.tiktok.com/', icon: siTiktok },
  { id: 'youtube', label: 'Mở YouTube TOEIC', href: 'https://www.youtube.com/', icon: siYoutube },
  { id: 'instagram', label: 'Mở Instagram TOEIC', href: 'https://www.instagram.com/', icon: siInstagram },
  { id: 'telegram', label: 'Chia sẻ qua Telegram', href: `https://t.me/share/url?url=${encodeURIComponent(SHARE_URL)}&text=${encodeURIComponent('Luyện TOEIC theo mục tiêu')}`, icon: siTelegram },
  { id: 'whatsapp', label: 'Chia sẻ qua WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`Luyện TOEIC theo mục tiêu ${SHARE_URL}`)}`, icon: siWhatsapp },
  { id: 'discord', label: 'Mở Discord', href: 'https://discord.com/', icon: siDiscord },
  { id: 'reddit', label: 'Chia sẻ lên Reddit', href: `https://www.reddit.com/submit?url=${encodeURIComponent(SHARE_URL)}&title=${encodeURIComponent('Luyện TOEIC theo mục tiêu')}`, icon: siReddit },
];

export const SocialShareLinks: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex max-w-full flex-wrap items-center justify-center gap-2 ${className}`} data-testid="social-share-links">
    <span className="mr-1 text-[11px] font-semibold text-slate-500">Mạng xã hội</span>
    {SOCIAL_LINKS.map((social) => (
      <a key={social.id} href={social.href} target="_blank" rel="noreferrer noopener" aria-label={social.label} title={social.label} className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-slate-700 shadow-xs ring-1 ring-slate-200 transition-transform hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:bg-slate-800 dark:ring-slate-700">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill={`#${social.icon.hex}`}><path d={social.icon.path} /></svg>
      </a>
    ))}
  </div>
);
