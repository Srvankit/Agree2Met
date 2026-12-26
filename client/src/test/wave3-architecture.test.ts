import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { aiService } from '@/services/aiService';
import { notificationsService } from '@/services/notificationsService';

describe('Wave 3 root architecture & cache decoupling', () => {
  it('keeps __root.tsx free of eager Shell, AppShell, and workspace service imports', () => {
    const src = fs.readFileSync(path.resolve('src/routes/__root.tsx'), 'utf8');
    expect(src).not.toMatch(/^\s*import\s+.*Shell.*from/m);
    expect(src).not.toMatch(/^\s*import\s+.*Button.*from\s+['"]\.\.\/components\/demo\/ui['"]/m);
    expect(src).not.toMatch(/pages\.module\.css/);
    expect(src).toMatch(/lazy\(/);
    expect(src).toContain('hydrated');
  });

  it('keeps Workspace.jsx free of eager aiService, notificationsService, and lifecycle imports', () => {
    const src = fs.readFileSync(path.resolve('src/context/Workspace.jsx'), 'utf8');
    expect(src).not.toMatch(/^\s*import\s+.*aiService.*from/m);
    expect(src).not.toMatch(/^\s*import\s+.*notificationsService.*from/m);
    expect(src).not.toMatch(/^\s*import\s+.*domain\/lifecycle/m);
    expect(src).toContain('agree2met:clear-workspace-caches');
  });

  it('clears service caches cleanly when agree2met:clear-workspace-caches event fires', () => {
    expect(() => {
      window.dispatchEvent(new Event('agree2met:clear-workspace-caches'));
    }).not.toThrow();
    expect(typeof aiService.clearCache).toBe('function');
    expect(typeof notificationsService.clearCache).toBe('function');
  });

  it('defers tab-only Detail queries and deduplicates self-diff version calls', () => {
    const src = fs.readFileSync(path.resolve('src/pages/Detail.jsx'), 'utf8');
    expect(src).toContain("if (tab !== 'Versions' || !isReal || !id || !realVersions.length) return;");
    expect(src).toContain('if (v1Num === v2Num)');
  });
});
