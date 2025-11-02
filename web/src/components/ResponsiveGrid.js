import { jsx as _jsx } from "react/jsx-runtime";
const ResponsiveGrid = ({ children, minWidth = 250, gap = 20, className = '', style = {} }) => {
    const gridStyle = {
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fill, minmax(${minWidth}px, 1fr))`,
        gap: `${gap}px`,
        ...style
    };
    return (_jsx("div", { className: `responsive-grid ${className}`, style: gridStyle, children: children }));
};
export default ResponsiveGrid;
