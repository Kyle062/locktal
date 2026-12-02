const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

const dayFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

const fullFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function parseDate(value) {
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isSameDay(left, right) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

export function formatChatTime(value) {
  const date = parseDate(value);
  if (!date) return value || "";

  const now = new Date();

  if (isSameDay(date, now)) return timeFormatter.format(date);
  if (date.getFullYear() === now.getFullYear()) return dayFormatter.format(date);

  return fullFormatter.format(date);
}

export function formatDateTime(value) {
  const date = parseDate(value);
  if (!date) return value || "";

  const now = new Date();
  const time = timeFormatter.format(date);

  if (isSameDay(date, now)) return time;
  if (date.getFullYear() === now.getFullYear()) {
    return `${dayFormatter.format(date)}, ${time}`;
  }

  return `${fullFormatter.format(date)}, ${time}`;
}
