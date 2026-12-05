import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const temp = await mkdtemp(path.join(tmpdir(), "lh-plugin-install-"));
const installer = path.join(temp, "install.mjs");
const dist = path.join(temp, "dist");
const data = path.join(temp, "data");
const target = path.join(data, "plugins", "zh-cn-localization", "dist");
const stateFile = path.join(data, "plugins-state.json");
const files = ["manifest.json", "main.js", "styles.css"];

function run(args) {
	const result = spawnSync(process.execPath, [installer, ...args], {
		encoding: "utf8",
		env: { ...process.env, LEARNHARNESS_DATA_DIR: data },
	});
	if (result.error) throw result.error;
	return result;
}

try {
	await mkdir(dist);
	await mkdir(target, { recursive: true });
	await copyFile(path.join(project, "install.mjs"), installer);
	for (const file of files) await copyFile(path.join(project, "dist", file), path.join(dist, file));
	await writeFile(path.join(target, "main.js"), "旧版本");

	await writeFile(stateFile, "{invalid");
	assert.notEqual(run(["--data-dir", data]).status, 0, "拒绝损坏的状态");
	assert.equal(await readFile(path.join(target, "main.js"), "utf8"), "旧版本");

	const previousState = '{"version":1,"enabled":{"another-plugin":true}}';
	await writeFile(stateFile, previousState);
	assert.notEqual(run(["--data-dir"]).status, 0, "缺失目录参数时停止安装");
	assert.equal(await readFile(stateFile, "utf8"), previousState);
	await rm(path.join(dist, "styles.css"));
	assert.notEqual(run(["--data-dir", data]).status, 0, "拒绝缺少样式的构建");
	assert.equal(await readFile(path.join(target, "main.js"), "utf8"), "旧版本");
	await copyFile(path.join(project, "dist", "styles.css"), path.join(dist, "styles.css"));

	const install = run(["--data-dir", data]);
	assert.equal(install.status, 0, install.stderr);
	const expected = { version: 1, enabled: { "another-plugin": true, "zh-cn-localization": true } };
	assert.deepEqual(JSON.parse(await readFile(stateFile, "utf8")), expected);
	for (const file of files) {
		assert.deepEqual(await readFile(path.join(target, file)), await readFile(path.join(dist, file)));
	}
	await writeFile(stateFile, JSON.stringify(expected));
	const reinstall = run([]);
	assert.equal(reinstall.status, 0, reinstall.stderr);
	assert.equal(await readFile(stateFile, "utf8"), JSON.stringify(expected), "已启用时无需重写状态");
	console.log("通过：损坏状态、缺失参数、缺失样式、首次安装及重复安装");
} finally {
	await rm(temp, { recursive: true, force: true });
}
