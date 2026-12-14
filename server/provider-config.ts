import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const DEFAULT_PROVIDER_ID = "better-paseo-antigravity";
export const CUSTOM_PREFIX = DEFAULT_PROVIDER_ID + "-";
// Set to "1" in a custom provider's env to include it in host-wide usage discovery.
export const HOST_USAGE_ENV = "BETTER_PASEO_ANTIGRAVITY_HOST_USAGE";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Paseo snapshots registrations synchronously on startup. Its settings API is
// async and cannot supply IDs in time. Leave all launch resolution to the host.
export function configuredProviderIds(home = process.env.PASEO_HOME ?? "~/.paseo"): string[] {
  const directory = home === "~" || home.startsWith("~/")
    ? join(homedir(), home.slice(2))
    : resolve(home);
  let config: unknown;
  try {
    const raw = readFileSync(resolve(directory, "config.json"), "utf8");
    config = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (error) {
    // JSON errors may include excerpts containing credentials.
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.warn("Antigravity: cannot read Paseo configuration; only the main provider is registered.");
    }
    return [];
  }
  if (!record(config) || !record(config.agents) || !record(config.agents.providers)) return [];
  return Object.entries(config.agents.providers)
    .filter(([id, entry]) =>
      id.startsWith(CUSTOM_PREFIX) &&
      /^[a-z0-9][a-z0-9-]*$/.test(id.slice(CUSTOM_PREFIX.length)) &&
      record(entry) && !Object.hasOwn(entry, "extends") && entry.enabled !== false,
    )
    .map(([id]) => id)
    .sort();
}

// Launch for a custom provider, derived from its config.json entry. Used when Paseo
// does not supply one during host-wide usage discovery.
export function configuredLaunch(
  id: string,
  home = process.env.PASEO_HOME ?? "~/.paseo",
): { command: string; args: string[]; env: Record<string, string> } | undefined {
  if (!id.startsWith(CUSTOM_PREFIX)) return undefined;
  const directory = home === "~" || home.startsWith("~/")
    ? join(homedir(), home.slice(2))
    : resolve(home);
  let config: unknown;
  try {
    config = JSON.parse(readFileSync(resolve(directory, "config.json"), "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return undefined;
  }
  if (!record(config) || !record(config.agents) || !record(config.agents.providers)) return undefined;
  const entry = config.agents.providers[id];
  if (!record(entry) || Object.hasOwn(entry, "extends") || entry.enabled === false) return undefined;
  const command = entry.command;
  if (!Array.isArray(command) || command.length === 0 || !command.every((c) => typeof c === "string")) {
    return undefined;
  }
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (typeof value === "string") env[key] = value;
  if (record(entry.env)) {
    for (const [key, value] of Object.entries(entry.env)) if (typeof value === "string") env[key] = value;
  }
  return { command: command[0] as string, args: command.slice(1) as string[], env };
}
