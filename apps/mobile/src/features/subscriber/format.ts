export function relativeTime(value: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  const days = Math.floor(seconds / 86400);
  return days < 7
    ? `${days}d ago`
    : new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatXaf(amount: number): string {
  return `${amount.toLocaleString()} XAF`;
}

/** Plan prices use whole XAF units and integer USD cents. */
export function formatPlanPrice(amount: number, currency = 'XAF'): string {
  if (currency.toUpperCase() === 'USD') {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(
      amount / 100,
    );
  }
  return formatXaf(amount);
}

export function formatDuration(days: number): string {
  if (days % 365 === 0) return days / 365 === 1 ? 'per year' : `every ${days / 365} years`;
  if (days % 30 === 0) return days / 30 === 1 ? 'per month' : `every ${days / 30} months`;
  return `every ${days} days`;
}
