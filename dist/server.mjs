import { assembleNodeAgentRuntime } from "@flue/runtime/internal";
import { i as require_dist, n as app_default, r as scannedAgents, t as db_default } from "./providers-DBEIcceS.mjs";
import { memory, sqlite } from "@flue/runtime/node";
// node_modules/@flue/vite/dist/bootstrap/node-server.mjs
var import_dist = require_dist();
/**
* The Node application bootstrap, loaded through the Vite graph as
* `virtual:flue/server`.
*
* This is the CLI's generated-entry template
* (packages/cli/src/lib/build-plugin-node.ts `generateRuntimeEntryPoint`)
* ported to a real, testable module. Instead of codegen splices it consumes
* Flue's virtual modules: the user's app (`virtual:flue/app`), the optional
* storage (`virtual:flue/db`), and the scanned `'use agent'` set
* (`virtual:flue/agents`).
*
* The registered agent set comes from the scan — `createAgentRouter()`
* mounts in app.ts are pure routers over it. There is no handler registry on
* this surface: mounting is the dispatch.
*/
/** Build the name-keyed registration records from the scanned agent set. */
function createAgentRegistrations() {
	return scannedAgents.map(({ agentName, agent }) => ({
		agentName,
		agent
	}));
}
async function loadFlueNodeApplication(options = {}) {
	const runtimeEnv = options.env ?? process.env;
	const isLocalMode = options.local === true;
	const storage = db_default !== void 0 ? db_default : isLocalMode && runtimeEnv.FLUE_DEV_STORAGE_DIR ? sqlite(runtimeEnv.FLUE_DEV_STORAGE_DIR) : memory();
	const runtime = assembleNodeAgentRuntime({
		agents: createAgentRegistrations(),
		storage,
		devMode: isLocalMode
	});
	const flueApp = app_default;
	if (!flueApp || typeof flueApp.fetch !== "function") {
		await runtime.close();
		throw new Error("[flue] app.ts default export must be a Hono app or an object with a fetch(request) method.");
	}
	return {
		fetch: (request, env) => flueApp.fetch(request, env),
		stop: () => runtime.close()
	};
}
async function startFlueNodeServer(options = {}) {
	const application = await loadFlueNodeApplication(options);
	const port = options.port ?? 3e3;
	let resolveReady;
	let rejectReady;
	const ready = new Promise((resolve, reject) => {
		resolveReady = resolve;
		rejectReady = reject;
	});
	const server = (0, import_dist.serve)({
		fetch: application.fetch,
		port,
		...options.hostname ? { hostname: options.hostname } : {},
		serverOptions: { requestTimeout: 0 }
	}, () => {
		if (!options.quiet) console.log(`[flue] Server listening on http://localhost:${port}`);
		options.onReady?.();
		resolveReady();
	});
	const onServerError = (error) => rejectReady(error);
	const onAbort = () => {
		server.closeAllConnections();
		server.close();
		rejectReady(options.signal?.reason ?? new DOMException("Aborted", "AbortError"));
	};
	server.once("error", onServerError);
	options.signal?.addEventListener("abort", onAbort, { once: true });
	if (options.signal?.aborted) onAbort();
	try {
		await ready;
	} catch (error) {
		server.closeAllConnections();
		server.close();
		await application.stop();
		throw error;
	} finally {
		server.off("error", onServerError);
		options.signal?.removeEventListener("abort", onAbort);
	}
	let stopping;
	return {
		async stop() {
			if (stopping) return stopping;
			stopping = (async () => {
				const errors = [];
				const httpClosed = new Promise((resolve) => server.close((error) => {
					if (error) errors.push(error);
					resolve();
				}));
				try {
					await application.stop();
				} catch (error) {
					errors.push(error);
				}
				server.closeAllConnections();
				await httpClosed;
				if (errors.length === 1) throw errors[0];
				if (errors.length > 1) throw new AggregateError(errors, "[flue] Node server shutdown failed.");
			})();
			return stopping;
		},
		closeSync() {
			server.closeAllConnections();
			server.close();
		}
	};
}
// node_modules/@flue/vite/dist/bootstrap/node-entry.mjs
/**
* The self-starting production entry for the Node target. `vite build` uses
* this module as the SSR input, producing `dist/server.mjs`: it starts the
* bootstrap's server on PORT (default 3000) and shuts down gracefully on
* SIGINT/SIGTERM/disconnect.
*/
var lifecycle = await startFlueNodeServer({ port: Number.parseInt(process.env.PORT || "3000", 10) });
async function stop(exitCode) {
	setTimeout(() => {
		console.error("[flue] Shutdown timed out, exiting.");
		process.exit(exitCode);
	}, 6e4).unref();
	await lifecycle.stop();
	process.exit(exitCode);
}
process.on("SIGINT", () => {
	stop(130);
});
process.on("SIGTERM", () => {
	stop(143);
});
process.on("disconnect", () => {
	stop(0);
});
export {};

//# sourceMappingURL=server.mjs.map