import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The published bundle manifest: patch declaration plus the shipped layer. */
function readPackageFile(name: string): string {
  const root = fileURLToPath(new URL("..", import.meta.url));
  return readFileSync(new URL(name, `file://${root}/`), "utf8");
}

describe("bundle manifest", () => {
  it("declares the dsh.bundle patch in package.json", () => {
    const manifest = JSON.parse(readPackageFile("package.json")) as {
      dsh?: { bundle?: { patch?: string } };
      files?: string[];
      engines?: { dsh?: string };
    };

    expect(manifest.dsh?.bundle?.patch).toBe("./cordis.patch.yml");
    expect(manifest.files).toContain("cordis.patch.yml");
    expect(manifest.engines?.dsh).toBe("^0.3.0-rc.1");
  });

  it("asks the installing profile for none of its peers", () => {
    const manifest = JSON.parse(readPackageFile("package.json")) as {
      peerDependencies?: Record<string, string>;
      peerDependenciesMeta?: Record<string, { optional?: boolean }>;
    };

    // The host runtime is supplied by the dsh installation, never by the
    // profile a user installs this package into.
    for (const name of Object.keys(manifest.peerDependencies ?? {})) {
      expect(
        manifest.peerDependenciesMeta?.[name]?.optional,
        `${name} must be an optional peer`,
      ).toBe(true);
    }
  });

  it("ships the theme row in cordis.patch.yml", () => {
    const patch = readPackageFile("cordis.patch.yml");

    expect(patch).toContain("id: dsh-themes-core");
    expect(patch).toContain('name: "@dshthemes/core"');
  });
});
