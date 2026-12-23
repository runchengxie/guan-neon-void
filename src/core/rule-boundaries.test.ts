// @ts-expect-error - node: builtins are outside the browser tsconfig
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// Loading Vite's declarations would install Node timer globals in the browser project.
interface Edge { isType: boolean; moduleRequest?: { value: string } }
interface Parsed {
  module: {
    staticImports: { entries: Edge[]; moduleRequest: { value: string } }[];
    staticExports: { entries: Edge[] }[];
  };
  program: unknown;
  errors: Error[];
}
const { parseSync } = await vi.importActual<{ parseSync(path: string, source: string): Parsed }>('vite');

const roots = [
  'fleet/sim', 'enemies/waves', 'enemies/boss-rules', 'player/progression',
  'combat/carrier-rules', 'combat/salvage-rules', 'combat/drops', 'combat/scoring',
  'combat/collision', 'combat/homing',
];
const browser = new Set([
  'document', 'window', 'navigator', 'localStorage', 'sessionStorage', 'fetch',
  'requestAnimationFrame', 'AudioContext', 'Audio', 'Image', 'WebGLRenderingContext',
]);

// Follow runtime edges only. A type-only Vector3 import does not load Three.js.
function checkRules(entries: string[], read: (path: string) => string | undefined) {
  const seen = new Set<string>();
  function visit(path: string, chain: string[]) {
    if (seen.has(path)) return;
    seen.add(path);
    const trace = [...chain, path];
    const source = read(path);
    if (source === undefined) throw new Error(trace.join(' -> '));
    const { program, errors, module } = parseSync(path, source);
    if (errors.length) throw new Error(errors[0].message);

    function follow(name: unknown) {
      if (typeof name !== 'string' || !name.startsWith('.')) {
        throw new Error([...trace, name ?? 'unknown import'].join(' -> '));
      }
      const url = new URL(name, `file:///${path}`);
      visit(url.pathname.slice(1).replace(/\.js$/, '.ts'), trace);
    }

    for (const item of module.staticImports) {
      if (!item.entries.length || item.entries.some(e => !e.isType)) follow(item.moduleRequest.value);
    }
    for (const item of module.staticExports) {
      for (const e of item.entries) if (e.moduleRequest && !e.isType) follow(e.moduleRequest.value);
    }

    function scan(node: unknown) {
      if (!node || typeof node !== 'object') return;
      if ('type' in node) {
        if (node.type === 'TSTypeAnnotation' || node.type === 'TSTypeAliasDeclaration') return;
        if (node.type === 'Identifier' && 'name' in node && browser.has(String(node.name))) {
          throw new Error([...trace, node.name].join(' -> '));
        }
        if (node.type === 'ImportExpression' && 'source' in node) {
          const source = node.source as { value?: unknown };
          follow(source.value);
        }
      }
      for (const child of Object.values(node)) scan(child);
    }
    scan(program);
  }
  for (const entry of entries) visit(entry, []);
}

describe('headless gameplay rules', () => {
  it('keeps runtime dependencies local and independent of browser APIs', () => {
    checkRules(roots.map(name => `src/${name}.ts`), path => readFileSync(path, 'utf8'));
  });

  it.each([
    ["import 'three';", 'three'],
    ["import('three/addons');", 'three/addons'],
    ['document.createElement("canvas");', 'document'],
  ])('reports the transitive path for %s', (source, cause) => {
    const files: Record<string, string> = {
      'sim.ts': "export * from './core/helper.js';",
      'core/helper.ts': "import { type Vector3 } from 'three'; import '../leaf.js';",
      'leaf.ts': source,
    };
    expect(() => checkRules(['sim.ts'], path => files[path])).toThrow(
      `sim.ts -> core/helper.ts -> leaf.ts -> ${cause}`,
    );
  });
});
