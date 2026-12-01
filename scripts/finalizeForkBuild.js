// Fork only. Runs at the end of the `@excalidraw/excalidraw` build.
//
// The fork bundles the internal packages (see `forkBundledPackages.js`), so
// the published package must not point at them by name:
//
// 1. Type declarations: `@excalidraw/<package>` is rewritten to the copy of
//    that package's declarations in `dist/types`. A host would otherwise need
//    every internal package installed, at the right version, only for types -
//    and a missing one turns into `any` without an error.
// 2. Checks, for the declarations and the bundles alike: whatever still names
//    an `@excalidraw/*` package must find it in the package's dependencies.
//    This is what fails when upstream adds an internal package.
const fs = require("fs");
const path = require("path");

const ts = require("typescript");

const { BUNDLED_PACKAGES } = require("./forkBundledPackages");

const PACKAGE_DIR = path.resolve(__dirname, "../packages/excalidraw");
const DIST_DIR = path.join(PACKAGE_DIR, "dist");
const TYPES_DIR = path.join(DIST_DIR, "types");

/** where each workspace package's declarations are emitted in `dist/types` */
const TYPE_ROOTS = {
  ...Object.fromEntries(
    BUNDLED_PACKAGES.map((name) => [name, path.join(TYPES_DIR, name, "src")]),
  ),
  // the editor itself, which `utils` refers to by name
  excalidraw: path.join(TYPES_DIR, "excalidraw"),
  utils: path.join(TYPES_DIR, "utils", "src"),
};

const INTERNAL_SPECIFIER = /^@excalidraw\/([^/]+)(?:\/(.+))?$/;

const errors = [];

const listFiles = (dir, test) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return listFiles(file, test);
    }
    return test(entry.name) ? [file] : [];
  });

const relative = (file) => path.relative(PACKAGE_DIR, file);

const resolveDeclaration = (typeRoot, subpath) => {
  const base = path.join(typeRoot, subpath ?? "index");
  return [`${base}.d.ts`, path.join(base, "index.d.ts")].find((candidate) =>
    fs.existsSync(candidate),
  );
};

const toRelativeSpecifier = (fromFile, declaration) => {
  const specifier = path
    .relative(path.dirname(fromFile), declaration)
    .replace(/(\/index)?\.d\.ts$/, "")
    .split(path.sep)
    .join("/");
  if (specifier === "") {
    return "./index";
  }
  return specifier.startsWith(".") ? specifier : `./${specifier}`;
};

const rewriteDeclarations = () => {
  let rewritten = 0;

  for (const file of listFiles(TYPES_DIR, (name) => name.endsWith(".d.ts"))) {
    const source = fs.readFileSync(file, "utf8");
    // every module the file names: imports, re-exports and `import("…")` types
    const imports = ts
      .preProcessFile(source, true, true)
      .importedFiles.filter(({ fileName }) =>
        INTERNAL_SPECIFIER.test(fileName),
      );

    let output = source;
    // back to front, so that the earlier positions stay valid
    for (const { fileName, pos } of imports.sort((a, b) => b.pos - a.pos)) {
      const [, name, subpath] = fileName.match(INTERNAL_SPECIFIER);
      const typeRoot = TYPE_ROOTS[name];

      if (!typeRoot) {
        // a real dependency (checked below)
        continue;
      }

      const declaration = resolveDeclaration(typeRoot, subpath);

      if (!declaration) {
        errors.push(
          `${relative(file)}: no declarations emitted for "${fileName}". ` +
            `Is the package in the "include" of packages/excalidraw/tsconfig.json?`,
        );
        continue;
      }

      // `pos` is where the string literal starts, quote included
      const start = pos + 1;
      const stop = start + fileName.length;

      if (output.slice(start, stop) !== fileName) {
        errors.push(
          `${relative(file)}: couldn't locate "${fileName}" to rewrite it.`,
        );
        continue;
      }

      output =
        output.slice(0, start) +
        toRelativeSpecifier(file, declaration) +
        output.slice(stop);
      rewritten++;
    }

    if (output !== source) {
      fs.writeFileSync(file, output);
    }
  }

  return rewritten;
};

const checkInternalPackagesAreInstallable = () => {
  const { dependencies = {}, peerDependencies = {} } = JSON.parse(
    fs.readFileSync(path.join(PACKAGE_DIR, "package.json"), "utf8"),
  );
  const installable = new Set([
    ...Object.keys(dependencies),
    ...Object.keys(peerDependencies),
  ]);

  const check = (file, specifier) => {
    const [, name] = specifier.match(INTERNAL_SPECIFIER) ?? [];
    if (name && !installable.has(`@excalidraw/${name}`)) {
      errors.push(
        `${relative(file)}: "${specifier}" is neither bundled nor a ` +
          `dependency. Add "${name}" to scripts/forkBundledPackages.js.`,
      );
    }
  };

  for (const file of listFiles(TYPES_DIR, (name) => name.endsWith(".d.ts"))) {
    const { importedFiles } = ts.preProcessFile(
      fs.readFileSync(file, "utf8"),
      true,
      true,
    );
    importedFiles.forEach(({ fileName }) => check(file, fileName));
  }

  for (const build of ["dev", "prod"]) {
    for (const file of listFiles(path.join(DIST_DIR, build), (name) =>
      name.endsWith(".js"),
    )) {
      const { importedFiles } = ts.preProcessFile(
        fs.readFileSync(file, "utf8"),
        true,
        true,
      );
      importedFiles.forEach(({ fileName }) => check(file, fileName));
    }
  }
};

const rewritten = rewriteDeclarations();
checkInternalPackagesAreInstallable();

if (errors.length) {
  const unique = [...new Set(errors)];
  const shown = unique.slice(0, 30).join("\n");
  const more = unique.length > 30 ? `\n… and ${unique.length - 30} more` : "";

  console.error(
    `\nThe fork build isn't self-contained (${unique.length} problems):\n\n${shown}${more}\n`,
  );
  process.exit(1);
}

console.info(
  `Pointed ${rewritten} type references at the bundled internal packages.`,
);
