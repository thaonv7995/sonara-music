import { jsx as _jsx } from "react/jsx-runtime";
const Container = ({ children, fluid = false, className = '', style = {} }) => {
    return (_jsx("div", { className: `container ${fluid ? 'container-fluid' : ''} ${className}`, style: style, children: children }));
};
export default Container;
