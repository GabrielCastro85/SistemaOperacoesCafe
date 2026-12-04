export interface DiscountNoteInput {
  id: string;
  originalCents: number;
  availableMilliSacks: number;
  coveredMilliSacks: number;
  previousDiscountCents: number;
  allocatedCents?: number;
}

export type DiscountAmount =
  | { mode: "PER_SACK"; centsPerSack: number }
  | { mode: "TOTAL"; totalCents: number };

function integer(value: number, label: string, minimum = 0): bigint {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`Valor inválido para ${label}.`);
  }
  return BigInt(value);
}

function safeNumber(value: bigint): number {
  return Number(integer(Number(value), "total"));
}

export function calculateCommercialDiscount(notes: readonly DiscountNoteInput[], amount: DiscountAmount) {
  if (!notes.length || new Set(notes.map(({ id }) => id)).size !== notes.length) {
    throw new Error("Selecione notas fiscais distintas.");
  }

  const lines = notes.map((note) => {
    const original = integer(note.originalCents, "valor original da nota", 1);
    const previous = integer(note.previousDiscountCents, "deságios anteriores");
    const available = integer(note.availableMilliSacks, "sacas da nota", 1);
    const covered = integer(note.coveredMilliSacks, "sacas abrangidas", 1);
    if (covered > available) throw new Error("A quantidade abrangida excede a quantidade da nota.");
    if (previous > original) throw new Error("Os deságios anteriores excedem o valor da nota.");

    const commercialLimit = (original * covered) / available;
    const remaining = original - previous;
    const limit = commercialLimit < remaining ? commercialLimit : remaining;
    return { note, original, previous, covered, limit };
  });
  const covered = lines.reduce((sum, line) => sum + line.covered, 0n);
  const total = amount.mode === "TOTAL"
    ? integer(amount.totalCents, "deságio total", 1)
    : (covered * integer(amount.centsPerSack, "deságio por saca", 1) + 500n) / 1000n;
  const limit = lines.reduce((sum, line) => sum + line.limit, 0n);
  if (total <= 0n || total > limit) {
    throw new Error("O deságio deve ser positivo e estar dentro do valor comercial disponível.");
  }

  const manual = lines.some(({ note }) => note.allocatedCents !== undefined);
  const allocations = lines.map(({ note, limit: noteLimit }, index) => {
    const numerator = total * noteLimit;
    const cents = manual ? integer(note.allocatedCents ?? 0, "rateio por nota") : numerator / limit;
    if (cents > noteLimit) throw new Error("O rateio excede o valor comercial disponível de uma nota.");
    return { index, cents, remainder: numerator % limit };
  });
  const allocated = allocations.reduce((sum, line) => sum + line.cents, 0n);
  if (manual && allocated !== total) throw new Error("A soma do rateio deve ser igual ao deságio total.");
  if (!manual) {
    const ranked = [...allocations].sort((a, b) => a.remainder === b.remainder
      ? a.index - b.index
      : a.remainder > b.remainder ? -1 : 1);
    for (const line of ranked.slice(0, safeNumber(total - allocated))) line.cents += 1n;
  }

  const original = lines.reduce((sum, line) => sum + line.original, 0n);
  const previous = lines.reduce((sum, line) => sum + line.previous, 0n);
  return {
    coveredMilliSacks: safeNumber(covered),
    originalCents: safeNumber(original),
    previousDiscountCents: safeNumber(previous),
    totalCents: safeNumber(total),
    adjustedCents: safeNumber(original - previous - total),
    allocations: lines.map(({ note }, index) => ({
      noteId: note.id,
      coveredMilliSacks: note.coveredMilliSacks,
      discountCents: safeNumber(allocations[index].cents)
    }))
  };
}
