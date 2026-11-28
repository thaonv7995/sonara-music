export function SonaraBrandMark({ size = 36 }: { size?: number }) {
  return (
    <img
      src="/icon-192.png"
      alt="Sonara"
      width={size}
      height={size}
      className="shrink-0 shadow-md"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.24),
        objectFit: 'cover',
      }}
    />
  );
}
