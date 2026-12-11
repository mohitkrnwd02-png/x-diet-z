import React, { useRef } from 'react';

interface SpecularGlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: 'card' | 'subcard';
  interactiveSpecular?: boolean;
  interactiveCascade?: boolean;
}

export const SpecularGlassCard: React.FC<SpecularGlassCardProps> = ({
  children,
  className = '',
  variant = 'card',
  interactiveSpecular = true,
  interactiveCascade = true,
  onPointerMove,
  onPointerLeave,
  ...rest
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (!interactiveSpecular || !containerRef.current || !sheenRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    sheenRef.current.style.opacity = '1';
    sheenRef.current.style.background = `radial-gradient(280px circle at ${x.toFixed(1)}px ${y.toFixed(
      1
    )}px, rgba(255, 255, 255, 0.14), rgba(205, 203, 202, 0.04) 42%, transparent 72%)`;
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e);
    if (!interactiveSpecular || !sheenRef.current) return;
    sheenRef.current.style.opacity = '0';
  };

  const baseClass = variant === 'subcard' ? 'glass-subcard' : 'glass-card';
  const cascadeClass = interactiveCascade ? 'cascade-card' : '';

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`${baseClass} ${cascadeClass} overflow-hidden ${className}`}
      {...rest}
    >
      {interactiveSpecular && (
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 z-[2]"
          style={{ opacity: 0 }}
        />
      )}
      <div className="relative z-[3]">{children}</div>
    </div>
  );
};
