export type DialogRequest =
  | {
      id: string;
      kind: "text";
      title: string;
      label: string;
      required: boolean;
      initialValue?: string;
      resolve: (value: string | null) => void;
    }
  | {
      id: string;
      kind: "decision";
      title: string;
      message: string;
      resolve: (value: boolean) => void;
    }
  | {
      id: string;
      kind: "choice";
      title: string;
      message: string;
      options: Array<{ value: string; label: string; primary?: boolean }>;
      resolve: (value: string | null) => void;
    };

type DialogListener = (request: DialogRequest) => void;

let listener: DialogListener | null = null;

export function registerDialogListener(nextListener: DialogListener | null): void {
  listener = nextListener;
}

export async function requestTextInput({ title, label, required = true, initialValue }: { title: string; label: string; required?: boolean; initialValue?: string }): Promise<string | null> {
  return new Promise((resolve) => {
    listener?.({ id: crypto.randomUUID(), kind: "text", title, label, required, initialValue, resolve });
  });
}

// Escolha entre opcoes com nome (o "Cancelar" devolve null).
export async function requestChoice({ title, message, options }: { title: string; message: string; options: Array<{ value: string; label: string; primary?: boolean }> }): Promise<string | null> {
  return new Promise((resolve) => {
    listener?.({ id: crypto.randomUUID(), kind: "choice", title, message, options, resolve });
  });
}

export async function requestDecision({ title, message }: { title: string; message: string }): Promise<boolean> {
  return new Promise((resolve) => {
    listener?.({ id: crypto.randomUUID(), kind: "decision", title, message, resolve });
  });
}
