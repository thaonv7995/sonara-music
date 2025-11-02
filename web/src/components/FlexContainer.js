import { jsx as _jsx } from "react/jsx-runtime";
const FlexContainer = ({ children, direction = 'row', wrap = 'wrap', justifyContent = 'flex-start', alignItems = 'stretch', gap = 20, className = '', style = {} }) => {
    const flexStyle = {
        display: 'flex',
        flexDirection: direction,
        flexWrap: wrap,
        justifyContent,
        alignItems,
        gap: typeof gap === 'number' ? `${gap}px` : gap,
        ...style
    };
    return (_jsx("div", { className: `flex-container ${className}`, style: flexStyle, children: children }));
};
export default FlexContainer;
