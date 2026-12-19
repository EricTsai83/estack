export type DiffOp = { type: "eq" | "add" | "del"; text: string; oldLine?: number; newLine?: number };

export function diffLines(a: string, b: string): DiffOp[] {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = x.length;
  const m = y.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { ops.push({ type: "eq", text: x[i], oldLine: i + 1, newLine: j + 1 }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ type: "del", text: x[i], oldLine: i + 1 }); i++; }
    else { ops.push({ type: "add", text: y[j], newLine: j + 1 }); j++; }
  }
  while (i < n) { ops.push({ type: "del", text: x[i], oldLine: i + 1 }); i++; }
  while (j < m) { ops.push({ type: "add", text: y[j], newLine: j + 1 }); j++; }
  return ops;
}

/** Groups changes with `context` unchanged lines around them. */
export function hunks(ops: DiffOp[], context = 2): DiffOp[][] {
  const keep = new Array(ops.length).fill(false);
  ops.forEach((op, k) => {
    if (op.type !== "eq") for (let d = -context; d <= context; d++) if (ops[k + d]) keep[k + d] = true;
  });
  const out: DiffOp[][] = [];
  let cur: DiffOp[] | null = null;
  ops.forEach((op, k) => {
    if (keep[k]) { (cur ??= []).push(op); }
    else if (cur) { out.push(cur); cur = null; }
  });
  if (cur) out.push(cur);
  return out;
}
