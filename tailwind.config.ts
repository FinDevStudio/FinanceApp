import type { Config } from "tailwindcss";
const config: Config = { content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"], theme: { extend: { colors: { ink: "#172b4d", muted: "#718096", line: "#e6ebf1", canvas: "#f5f8fb", brand: "#087e65" }, boxShadow: { card: "0 2px 12px rgba(16, 38, 67, .045)" } } }, plugins: [] };
export default config;
