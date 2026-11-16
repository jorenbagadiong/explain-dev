// Server-only notice shared by Practice routes. Kept separate so /practice does not pull in the workspace loader.
export function PrototypeNotice() {
  return (
    <aside
      aria-label="About the Coding Lab"
      className="mt-6 rounded-xl border border-dashed bg-muted/30 p-4 text-sm leading-6 text-muted-foreground"
      data-lab-limitations=""
    >
      <p>
        <span className="font-medium text-foreground">Research prototype.</span> When code execution
        is available, your code runs in an isolated browser sandbox.
      </p>
      <ul className="mt-2 list-outside list-disc space-y-1 pl-5 marker:text-primary">
        <li>TypeScript types are removed, not checked. Type errors are not reported.</li>
        <li>
          Only <code className="font-mono text-foreground">react</code> and{" "}
          <code className="font-mono text-foreground">react-dom/client</code> can be imported.
        </li>
        <li>
          Drafts and learning progress are saved in this browser, with no cloud sync. Clearing
          browser storage can remove saved progress. Saved code stays inert until you choose Run or
          Run Tests.
        </li>
        <li>
          Sandbox networking is restricted, but some requests to the configured preview host may
          still occur. Hosting providers may receive ordinary request metadata.
        </li>
        <li>Do not enter passwords, API keys, or sensitive personal information into your code.</li>
      </ul>
    </aside>
  )
}
