import fs from "fs";
import path from "path";

import { rollup } from "rollup";

import resolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import terser from "@rollup/plugin-terser";
import esbuild from "rollup-plugin-esbuild";
import { rollupTypes } from "./rollup-types";

export async function rollupBundle(config: {
	input: string;
	dist: string;
	root: string;
	formats?: ("cjs" | "esm" | "iife")[];
	minify?: boolean;
	external?: string[];
}) {
	if (!config?.input) return;

	const { input, dist, root, formats, minify = true, external = [] } = config;

	if (!dist) return;

	// Rollup 实时打包（纯 require 代码）
	const bundle = await rollup({
		input,
		external,
		plugins: [
			resolve({ extensions: [".ts", ".js"] }),
			commonjs(),
			esbuild({
				target: "es2022",
				sourceMap: true,
				tsconfig: path.resolve(root, "tsconfig.biuld.json"),
			}),
		],
	});

	if (!Array.isArray(formats)) return;

	for (const format of formats) {
		switch (format) {
			case "cjs":
				await bundle.write({
					dir: dist + "/cjs",
					format: "cjs",
					preserveModules: false,
					preserveModulesRoot: "src",
					entryFileNames: "[name].cjs",
					chunkFileNames: "[name].cjs",
					plugins: minify ? [terser()] : [],
				});
				break;
			case "esm":
				await bundle.write({
					dir: dist + "/esm",
					format: "esm",
					preserveModules: true,
					preserveModulesRoot: "src",

					plugins: minify ? [terser()] : [],
				});
				break;
		}
	}

	if (/ts$/.test(input)) {
		await rollupTypes(input, path.resolve(dist, "types/index.d.ts"));
	}

	bundle.close();
}
