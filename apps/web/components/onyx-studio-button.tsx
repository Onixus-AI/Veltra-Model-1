import Link from "next/link";

// The Onyx button opens the website studio. The mascot image is the same one used across Workspace.
export default function OnyxStudioButton({ href = "/workspace/studio" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm font-medium text-neutral-900 shadow-sm hover:bg-neutral-50"
    >
      <img src="/team/onyx-v1.png" alt="" width={36} height={36} className="h-9 w-9 rounded-full object-cover" />
      <span>Build my website with Onyx</span>
    </Link>
  );
}
