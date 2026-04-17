const js = require("@eslint/js");
const next = require("eslint-config-next");

module.exports = [
  js.configs.recommended,
  ...next,
  {
    ignores: [".next/**", "node_modules/**", "out/**"],
  },
];
