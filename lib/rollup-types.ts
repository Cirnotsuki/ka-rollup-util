import { rollup } from "rollup";
import dts from "rollup-plugin-dts";

export async function rollupTypes(sourceFile: string, distFile: string) {
	const dtsBundle = await rollup({
		input: sourceFile,
		plugins: [dts({})],
	});

	await dtsBundle.write({
		file: distFile,
		format: "es",
	});

	dtsBundle.close();
}
