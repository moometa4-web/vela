const DAY = 24 * 60 * 60 * 1000;

export function getDateKey(date = new Date()): string {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

export function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatDateLabel(dateKey: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(parseDateKey(dateKey));
}

export function formatShortDate(dateKey: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    day: "numeric",
    month: "short",
  }).format(parseDateKey(dateKey));
}

export function formatWeekdayShort(dateKey: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    weekday: "short",
  }).format(parseDateKey(dateKey));
}

export function formatMonthYear(date: Date): string {
  return new Intl.DateTimeFormat("th-TH", {
    month: "long",
    year: "numeric",
  }).format(date);
}

export function isFutureDate(dateKey: string, todayKey = getDateKey()): boolean {
  return dateKey > todayKey;
}

export function getLastDateKeys(count: number, endDateKey = getDateKey()): string[] {
  const endDate = parseDateKey(endDateKey);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(endDate);
    date.setDate(endDate.getDate() - (count - index - 1));
    return getDateKey(date);
  });
}

export function shiftDateKey(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + days);
  return getDateKey(date);
}

export function buildMonthGrid(year: number, month: number): Array<string | null> {
  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<string | null> = Array.from({ length: firstDayIndex }, () => null);

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(getDateKey(new Date(year, month, day)));
  }

  return cells;
}

export function countDaysBetween(startKey: string, endKey: string): number {
  const start = parseDateKey(startKey).getTime();
  const end = parseDateKey(endKey).getTime();
  return Math.round((end - start) / DAY);
}
