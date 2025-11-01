import React from 'react';

interface ResponsiveGridProps {
  children: React.ReactNode;
  minWidth?: number;
  gap?: number;
  className?: string;
  style?: React.CSSProperties;
}

const ResponsiveGrid: React.FC<ResponsiveGridProps> = ({
  children,
  minWidth = 250,
  gap = 20,
  className = '',
  style = {}
}) => {
  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, minmax(${minWidth}px, 1fr))`,
    gap: `${gap}px`,
    ...style
  };

  return (
    <div className={`responsive-grid ${className}`} style={gridStyle}>
      {children}
    </div>
  );
};

export default ResponsiveGrid;
