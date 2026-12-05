// 把构建产物安装到 LearnHarness 的插件目录，并打开插件开关。
// 用法：
//   npm run install-plugin
//   node install.mjs --data-dir "D:/somewhere/LearnHarness/data"
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, "dist");
const PLUGIN_ID = "zh-cn-localization";
const BUILD_FILES = ["main.js", "styles.css", "manifest.json"];

function parseDataDir(argv) {
	let dataDir = null;
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--data-dir" || arg === "-d") dataDir = argv[++i];
		else if (arg.startsWith("--data-dir=")) dataDir = arg.slice("--data-dir=".length);
		else throw new Error(`未知参数：${arg}`);
		if (!dataDir?.trim() || dataDir.startsWith("-")) {
			throw new Error("--data-dir 需要指定 LearnHarness 数据目录");
		}
	}
	return dataDir;
}

/**
 * 默认位置：
 *   Windows  %APPDATA%\LearnHarness\data
 *   macOS    ~/Library/Application Support/LearnHarness/data
 *   Linux    ~/.config/LearnHarness/data
 */
function defaultDataDir() {
	if (process.env.LEARNHARNESS_DATA_DIR) return process.env.LEARNHARNESS_DATA_DIR;
	const home = process.env.HOME || process.env.USERPROFILE || "";
	if (process.platform === "win32") {
		const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
		return path.join(appData, "LearnHarness", "data");
	}
	if (process.platform === "darwin") {
		return path.join(home, "Library", "Application Support", "LearnHarness", "data");
	}
	const configHome = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
	return path.join(configHome, "LearnHarness", "data");
}

async function readState(stateFile) {
	try {
		const raw = await readFile(stateFile, "utf8");
		const state = JSON.parse(raw);
		if (!state || typeof state.enabled !== "object" || !state.enabled || Array.isArray(state.enabled)
			|| (state.version !== undefined && state.version !== 1)) {
			throw new Error("plugins-state.json 结构异常，拒绝改写");
		}
		return state;
	} catch (error) {
		if (error && error.code === "ENOENT") return { version: 1, enabled: {} };
		throw error;
	}
}

async function main() {
	const dataDir = path.resolve(parseDataDir(process.argv.slice(2)) ?? defaultDataDir());
	const targetDist = path.join(dataDir, "plugins", PLUGIN_ID, "dist");
	const stateFile = path.join(dataDir, "plugins-state.json");
	const files = await readdir(DIST, { withFileTypes: true }).catch((error) => {
		if (error.code !== "ENOENT") throw error;
		throw new Error(`找不到构建产物：${DIST}，请先运行 npm run build`);
	});
	for (const required of BUILD_FILES) {
		if (!files.some((file) => file.name === required && file.isFile())) {
			throw new Error(`dist 不完整（缺 ${required}），请先运行 npm run build`);
		}
	}

	const state = await readState(stateFile);
	const before = state.enabled[PLUGIN_ID] ?? "(新增)";
	await mkdir(targetDist, { recursive: true });
	for (const file of BUILD_FILES) {
		await copyFile(path.join(DIST, file), path.join(targetDist, file));
	}

	if (before !== true) {
		state.enabled[PLUGIN_ID] = true;
		const pendingState = `${stateFile}.${randomUUID()}.tmp`;
		try {
			await writeFile(pendingState, `${JSON.stringify(state, null, "\t")}\n`, { encoding: "utf8", flag: "wx" });
			await rename(pendingState, stateFile);
		} finally {
			await rm(pendingState, { force: true });
		}
	}

	console.log(`已安装到：${targetDist}`);
	console.log(`文件：${BUILD_FILES.join("、")}`);
	console.log(`启用状态：${before} → true（见 ${stateFile}）`);
	console.log("重启 LearnHarness 生效。");
}

try {
	await main();
} catch (error) {
	console.error(String(error && error.message ? error.message : error));
	process.exitCode = 1;
}
