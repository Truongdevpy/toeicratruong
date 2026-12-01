import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'surface' | 'peach' | 'rose' | 'mint' | 'lavender' | 'sky' | 'yellow' | 'cream';
  hoverable?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = 'default',
  hoverable = false,
  className = '',
  ...props
}) => {
  const variantStyles = {
    default: 'bg-white dark:bg-[#131C31] border-hairline dark:border-slate-800 text-charcoal dark:text-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]',
    surface: 'bg-surface border-hairline text-charcoal',
    peach: 'bg-card-tint-peach border-amber-200/60 text-charcoal',
    rose: 'bg-card-tint-rose border-rose-200/60 text-charcoal',
    mint: 'bg-card-tint-mint border-emerald-200/60 text-charcoal',
    lavender: 'bg-card-tint-lavender border-purple-200/60 text-charcoal',
    sky: 'bg-card-tint-sky border-blue-200/60 text-charcoal',
    yellow: 'bg-card-tint-yellow border-amber-200/60 text-charcoal',
    cream: 'bg-card-tint-cream border-stone-200/60 text-charcoal',
  }[variant];

  const hoverStyles = hoverable ? 'interactive-card cursor-pointer hover:-translate-y-0.5 hover:border-indigo-200 dark:hover:border-indigo-700/70 transition-all duration-200 ease-out' : '';

  return (
    <div
      className={`rounded-xl border p-4 sm:p-5 transition-all duration-200 ease-out ${variantStyles} ${hoverStyles} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
