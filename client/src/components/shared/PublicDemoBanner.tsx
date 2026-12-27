import { Info } from 'lucide-react';

/**
 * Persistent disclosure banner rendered strictly inside isolated public demo builds
 * (VITE_PUBLIC_DEMO_BUILD=true via client/vite.demo.config.ts). Dead-code-eliminated
 * in real-mode production builds.
 */
export function PublicDemoBanner() {
  return (
    <div
      role="region"
      aria-label="Public demonstration notice"
      data-testid="public-demo-banner"
      className="w-full border-b border-[var(--border)] bg-[#132A49] px-4 py-2 text-center text-xs leading-snug text-[#F4F8FB]"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2">
        <Info className="h-3.5 w-3.5 shrink-0 text-[#5CDBCA]" aria-hidden="true" />
        <span>
          <strong className="font-semibold text-white">Public Demonstration Mode</strong>
          {' · '}
          Synthetic example data stays locally in your browser. Do not enter real passwords,
          upload sensitive documents, or treat simulated signatures as legally binding.
        </span>
      </div>
    </div>
  );
}
