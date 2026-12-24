import react from "@live-orders/prettier-config/react";

/** @type {import("prettier").Config} */
export default {
  ...react,
  // Tailwind v4: o plugin lê o CSS de entrada para conhecer as classes.
  tailwindStylesheet: "./src/index.css",
};
