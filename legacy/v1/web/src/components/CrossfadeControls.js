import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
const CrossfadeControls = ({ crossfadeEnabled, setCrossfadeEnabled, crossfadeDuration, setCrossfadeDuration, gaplessEnabled, setGaplessEnabled }) => {
    const [showSettings, setShowSettings] = useState(false);
    const handleDurationChange = (e) => {
        setCrossfadeDuration(Number(e.target.value));
    };
    return (_jsxs("div", { className: "crossfade-controls", children: [_jsx("button", { className: `ghost-button ${(crossfadeEnabled || gaplessEnabled) ? 'ghost-button--active' : ''}`, onClick: () => setShowSettings(!showSettings), children: crossfadeEnabled ? 'Crossfade: On' : gaplessEnabled ? 'Gapless: On' : 'Transition: Off' }), showSettings && (_jsxs("div", { className: "crossfade-settings", children: [_jsxs("div", { className: "crossfade-settings__options", children: [_jsxs("label", { className: "crossfade-settings__option", children: [_jsx("input", { type: "radio", name: "playback-mode", checked: !crossfadeEnabled && !gaplessEnabled, onChange: () => {
                                            setCrossfadeEnabled(false);
                                            setGaplessEnabled(false);
                                        } }), _jsx("span", { children: "Normal" })] }), _jsxs("label", { className: "crossfade-settings__option", children: [_jsx("input", { type: "radio", name: "playback-mode", checked: gaplessEnabled && !crossfadeEnabled, onChange: () => {
                                            setGaplessEnabled(true);
                                            setCrossfadeEnabled(false);
                                        } }), _jsx("span", { children: "Gapless" })] }), _jsxs("label", { className: "crossfade-settings__option", children: [_jsx("input", { type: "radio", name: "playback-mode", checked: crossfadeEnabled, onChange: () => {
                                            setCrossfadeEnabled(true);
                                            setGaplessEnabled(true);
                                        } }), _jsx("span", { children: "Crossfade" })] })] }), crossfadeEnabled && (_jsx("div", { className: "crossfade-settings__duration", children: _jsxs("label", { children: [_jsxs("span", { children: ["Duration: ", crossfadeDuration, "s"] }), _jsx("input", { type: "range", min: "1", max: "12", step: "0.5", value: crossfadeDuration, onChange: handleDurationChange })] }) }))] }))] }));
};
export default CrossfadeControls;
