// Fork only.
//
// The fork bundles the internal packages into `@dwelle/excalidraw` instead of
// depending on them, so it can change them without publishing them under
// `@excalidraw/`. This list is the single source for it: `buildPackage.js`
// bundles their code and `finalizeForkBuild.js` points the type declarations
// at the copies the package ships.
//
// When upstream adds an internal package, add it here and to the `include` of
// `packages/excalidraw/tsconfig.json`. `finalizeForkBuild.js` fails the build
// until both are done.
const path = require("path");

const BUNDLED_PACKAGES = [
  "common",
  "element",
  "fractional-indexing",
  "history",
  "laser-pointer",
  "math",
  "sloppy",
];

/** esbuild aliases which bundle the packages' sources */
const BUNDLED_PACKAGE_ALIASES = Object.fromEntries(
  BUNDLED_PACKAGES.map((name) => [
    `@excalidraw/${name}`,
    path.resolve(__dirname, `../packages/${name}/src`),
  ]),
);

module.exports = { BUNDLED_PACKAGES, BUNDLED_PACKAGE_ALIASES };
