const fs = require("fs");
const { execSync } = require("child_process");

const { BUNDLED_PACKAGES } = require("./forkBundledPackages");
// const core = require("@actions/core");

const excalidrawDir = `${__dirname}/../packages/excalidraw`;
const excalidrawPackage = `${excalidrawDir}/package.json`;
const pkg = require(excalidrawPackage);

const getShortCommitHash = () => {
  return execSync("git rev-parse --short HEAD").toString().trim();
};

const publish = () => {
  try {
    const version = `${pkg.version}-${getShortCommitHash()}`;
    pkg.version = version;

    fs.writeFileSync(excalidrawPackage, JSON.stringify(pkg, null, 2), "utf8");

    console.info("installing deps...");
    execSync(`pnpm install --frozen-lockfile`, { stdio: "inherit" });

    console.info("bulding package...");
    execSync(`pnpm run build:esm`, { cwd: excalidrawDir, stdio: "inherit" });

    console.info("publishing package...");
    pkg.name = "@dwelle/excalidraw";
    // bundled packages aren't published under @excalidraw/, so the published
    // package can't depend on them
    for (const name of BUNDLED_PACKAGES) {
      delete pkg.dependencies?.[`@excalidraw/${name}`];
    }
    fs.writeFileSync(excalidrawPackage, JSON.stringify(pkg, null, 2), "utf8");
    // pnpm applies `publishConfig.exports`; --no-git-checks because the
    // version and name changes above stay uncommitted
    execSync(`pnpm publish --no-git-checks`, {
      cwd: excalidrawDir,
      stdio: "inherit",
    });

    console.info(`Published ${pkg.name}@latest 🎉`);
    // core.setOutput(
    //   "result",
    //   `**Latest version has been published** [@dwelle/excalidraw@${pkg.version}](https://www.npmjs.com/package/@excalidraw/excalidraw/v/${pkg.version}) :rocket:`,
    // );
  } catch (error) {
    // core.setOutput("result", "package couldn't be published :warning:!");
    if (error.output) {
      console.error("stdout:", error.output[1]?.toString());
      console.error("stderr:", error.output[2]?.toString());
    } else {
      console.error(error);
    }
    process.exit(1);
  }
};

console.info("Publish in progress...");
publish();
