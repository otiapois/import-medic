// Independent GS1 Mod 10 oracle. The data weights are counted from the left.
export function gs1CheckDigit(payload: string): string {
  const weights = payload.length % 2 === 0 ? [1, 3] : [3, 1];
  let total = 0;
  for (let index = 0; index < payload.length; index++) {
    total += (payload.charCodeAt(index) - 48) * weights[index % 2];
  }
  return String(Math.ceil(total / 10) * 10 - total);
}
