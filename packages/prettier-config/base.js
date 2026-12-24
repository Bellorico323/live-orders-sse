// Configuração compartilhada (API, raiz e base do front).
// Os valores são os padrões do Prettier, escritos de forma explícita para
// ficar claro qual é o estilo do projeto.

/** @type {import("prettier").Config} */
export default {
  printWidth: 80,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  arrowParens: "always",
  endOfLine: "lf",
};
