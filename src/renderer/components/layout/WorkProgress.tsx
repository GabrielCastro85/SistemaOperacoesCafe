import type { ReactNode } from "react";

interface WorkStep {
  label: string;
  state?: "current" | "complete";
  target?: string;
}

export function WorkProgress({ label, steps, summary }: { label: string; steps: WorkStep[]; summary?: ReactNode }): JSX.Element {
  return (
    <div className="work-progress">
      <ol aria-label={label}>
        {steps.map(({ label: stepLabel, state, target }, index) => (
          <li key={stepLabel} data-state={state} aria-current={state === "current" ? "step" : undefined}>
            {target ? <button type="button" onClick={() => {
              const section = document.getElementById(target);
              section?.focus({ preventScroll: true });
              section?.scrollIntoView({ block: "start", behavior: "smooth" });
            }}><span aria-hidden="true">{index + 1}</span>{stepLabel}</button> : <span><span aria-hidden="true">{index + 1}</span>{stepLabel}</span>}
          </li>
        ))}
      </ol>
      {summary ? <p className="work-progress__summary" aria-live="polite">{summary}</p> : null}
    </div>
  );
}
