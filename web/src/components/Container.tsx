import React from 'react';

interface ContainerProps {
  children: React.ReactNode;
  fluid?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const Container: React.FC<ContainerProps> = ({
  children,
  fluid = false,
  className = '',
  style = {}
}) => {
  return (
    <div 
      className={`container ${fluid ? 'container-fluid' : ''} ${className}`}
      style={style}
    >
      {children}
    </div>
  );
};

export default Container;
