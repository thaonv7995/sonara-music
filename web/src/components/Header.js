import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
const Header = ({ search, setSearch, handleSearchSubmit }) => {
    return (_jsx("header", { className: "header", children: _jsx("div", { className: "header__search", children: _jsxs("form", { className: "header__search-form", onSubmit: handleSearchSubmit, children: [_jsx("input", { type: "search", placeholder: "Search songs, artists, albums\u2026", value: search, onChange: (event) => setSearch(event.target.value) }), _jsx("button", { type: "submit", children: "Search" })] }) }) }));
};
export default Header;
