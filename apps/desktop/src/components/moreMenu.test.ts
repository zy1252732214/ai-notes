import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { placeMoreMenu } from './moreMenu';

const stylesPath = join(dirname(fileURLToPath(import.meta.url)), '../styles.css');
const topBarPath = join(dirname(fileURLToPath(import.meta.url)), 'TopBar.tsx');

function ruleBody(css: string, selector: string): string {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies: string[] = [];
  for (const match of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map((item) => item.trim());
    if (selectors.includes(selector)) bodies.push(match[2] ?? '');
  }
  return bodies.join('\n');
}

describe('more menu', () => {
  it('opens below the anchor and stays inside the viewport', () => {
    expect(placeMoreMenu({ bottom: 48, right: 320 }, 1280, 4)).toEqual({ top: 52, right: 960 });
    expect(placeMoreMenu({ bottom: 48, right: 1280 }, 1280, 4)).toEqual({ top: 52, right: 0 });
    expect(placeMoreMenu({ bottom: 40, right: 1400 }, 1280, 4).right).toBe(0);
    expect(placeMoreMenu({ bottom: 48, right: 320 }, 1280, 4).top).toBeGreaterThan(48);
  });

  it('is fixed above the workbench so the top bar and sheet cannot clip it', () => {
    const css = readFileSync(stylesPath, 'utf8');
    const panel = ruleBody(css, '.more-menu-panel');
    const topbar = ruleBody(css, '.topbar');
    const tabs = ruleBody(css, '.tabs');
    const sheet = ruleBody(css, '.sheet');

    expect(panel).toMatch(/position:\s*fixed/);
    expect(panel).toMatch(/z-index:\s*25/);
    expect(panel).not.toMatch(/position:\s*absolute/);
    expect(topbar).toMatch(/overflow-x:\s*auto/);
    expect(tabs).toMatch(/overflow-x:\s*auto/);
    expect(sheet).toMatch(/overflow:\s*hidden/);
  });

  it('portals the menu out of the top bar and still offers every action', () => {
    const source = readFileSync(topBarPath, 'utf8');
    expect(source).toContain('createPortal');
    expect(source).toContain('placeMoreMenu');
    expect(source).toContain('全文');
    expect(source).toContain('跳转');
    expect(source).toContain('插件');
    expect(source).toContain('切换主题');
  });
});
