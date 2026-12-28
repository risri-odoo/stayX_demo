export function StayXLogo({
  variant = 'dark',
  size = 'lg',
}: {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'lg';
}) {
  const box = size === 'lg' ? 'w-16 h-16 rounded-2xl text-2xl' : 'w-12 h-12 rounded-xl text-xl';
  const style =
    variant === 'dark'
      ? 'bg-stayx-navyDark border border-white/25 text-white'
      : 'bg-stayx-navy text-white shadow-md';

  return (
    <div
      className={`${box} ${style} flex items-center justify-center font-bold tracking-tight select-none`}
    >
      X
    </div>
  );
}
