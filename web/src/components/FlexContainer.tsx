import React from 'react';

interface FlexContainerProps {
  children: React.ReactNode;
  direction?: 'row' | 'column' | 'row-reverse' | 'column-reverse';
  wrap?: 'nowrap' | 'wrap' | 'wrap-reverse';
  justifyContent?: 'flex-start' | 'flex-end' | 'center' | 'space-between' | 'space-around' | 'space-evenly';
  alignItems?: 'stretch' | 'flex-start' | 'flex-end' | 'center' | 'baseline';
  gap?: number | string;
  className?: string;
  style?: React.CSSProperties;
}

const FlexContainer: React.FC<FlexContainerProps> = ({
  children,
  direction = 'row',
  wrap = 'wrap',
  justifyContent = 'flex-start',
  alignItems = 'stretch',
  gap = 20,
  className = '',
  style = {}
}) => {
  const flexStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: direction,
    flexWrap: wrap,
    justifyContent,
    alignItems,
    gap: typeof gap === 'number' ? `${gap}px` : gap,
    ...style
  };

  return (
    <div className={`flex-container ${className}`} style={flexStyle}>
      {children}
    </div>
  );
};

export default FlexContainer;
