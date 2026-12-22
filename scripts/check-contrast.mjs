#!/usr/bin/env node
// Measured WCAG contrast for the token pairs text actually sits on, both themes.
const pairs = [
  // [fg, bg, label, min]
  ["#1f170e", "#faf7f0", "light body cocoa-900/paper", 4.5],
  ["#5c4f3a", "#faf7f0", "light muted cocoa-600/paper", 4.5],
  ["#fffdf9", "#1f170e", "light btn-primary parchment/cocoa-900", 4.5],
  ["#7a4d0e", "#fbf3e0", "light honey-700/honey-50", 4.5],
  ["#f7f0e0", "#14100c", "dark body cocoa-900/paper", 4.5],
  ["#c6b48f", "#14100c", "dark muted cocoa-600/paper", 4.5],
  ["#1a1206", "#b7791f", "dark btn-primary ink/honey-500", 4.5],
  ["#eed49b", "#2a2010", "dark honey-800/honey-50", 4.5],
];
const lum = (hex) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
let fail = 0;
for (const [fg, bg, label, min] of pairs) {
  const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
  console.log(`${ratio.toFixed(2)}:1 ${label} (min ${min})`);
  if (ratio < min) fail++;
}
process.exit(fail ? 1 : 0);
