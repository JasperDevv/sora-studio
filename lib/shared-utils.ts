export function uid(prefix: string) {
  const id = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${id}`;
}

export function humanDuration(seconds: number) {
  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return `${minutes}m ${remainder}s`;
}
