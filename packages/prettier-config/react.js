// Front (React + Tailwind): a base mais a ordenação das classes do Tailwind.
// O plugin é importado como objeto (e não pelo nome) para ser resolvido a partir
// deste pacote, onde ele está instalado.
import * as tailwind from "prettier-plugin-tailwindcss";
import base from "./base.js";

/** @type {import("prettier").Config} */
export default {
  ...base,
  plugins: [tailwind],
};
