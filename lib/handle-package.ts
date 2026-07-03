import fs from "fs";
import path from "path";
import { RollUpConfig } from "../types";
import { handleExports } from "./handle-exports";

export async function handlePackage(pkgPath: string, config: RollUpConfig) {
	if (!fs.existsSync(pkgPath)) return;
	const { input, dist } = config;
	const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
	pkg.exports = {};

	const rootDir = path.dirname(config.dist);
	function mergeExports(
		route: string,
		type: "types" | "import" | "require",
		relativePath: string,
		cb?: (relativePath: string) => {} | void,
	) {
		const filePath = path.resolve(rootDir, relativePath);
		if (!fs.existsSync(filePath)) return false;
		if (!route.startsWith(".")) {
			route = "./" + route;
		}
		pkg.exports = {
			...pkg.exports,
			[route]: {
				...pkg.exports[route],
				[type]: relativePath,
			},
		};

		if (typeof cb === "function") {
			cb(relativePath);
		}
		return true;
	}

	if (/\.ts$/.test(input)) {
		mergeExports(".", "types", "./dist/types/index.d.ts", (relativePath) => {
			pkg.types = relativePath;
		});
	} else {
		delete pkg.types;
	}

	if (config.formats.includes("esm")) {
		mergeExports(".", "import", "./dist/esm/index.js", (relativePath) => {
			pkg.module = relativePath;
		});
	} else {
		delete pkg.module;
	}
	if (config.formats.includes("cjs")) {
		mergeExports(".", "require", "./dist/cjs/index.cjs", (relativePath) => {
			pkg.main = relativePath;
		});
	} else {
		delete pkg.main;
	}

	if (!config.formats.includes("esm")) return;
	if (!config.exports) return;

	const esmDist = path.resolve(dist, "esm");
	const esmExports = fs.readdirSync(esmDist).find((file) => file === config.exports + ".js");
	if (!esmExports) return;
	handleExports(path.resolve(esmDist, esmExports));

	fs.readdirSync(path.resolve(esmDist, config.exports)).forEach((file) => {
		const name = path.basename(file, path.extname(file));
		mergeExports(name, "import", `./dist/esm/${config.exports}/${file}`);
		mergeExports(name, "types", `./dist/types/${name}.d.ts`);
	});

	pkg.publishConfig = {
		access: "public",
	};

	fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), "utf-8");
}
