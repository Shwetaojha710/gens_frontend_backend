export interface ShiftDropdownOption {
  value: string;
  label: string;
  name: string;
  timing: string;
}

function formatShiftClock(raw: any): string {
  const text = String(raw || '').trim();
  const match = text.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 23 || minute > 59) return '';
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function workingShiftTiming(group: any): string {
  const rows = Array.isArray(group?.shifts) ? group.shifts : [];
  const counts = new Map<string, number>();

  rows.forEach((row: any) => {
    if (row?.is_week_off === true || row?.is_week_off === 'Week Off') return;
    const startRaw = String(row?.startTime || '').trim();
    const endRaw = String(row?.endTime || '').trim();
    const start = formatShiftClock(startRaw);
    const end = formatShiftClock(endRaw);
    if (!start || !end) return;
    if (/^00:00/.test(startRaw) && /^00:00/.test(endRaw)) return;
    const timing = `${start} – ${end}`;
    counts.set(timing, (counts.get(timing) || 0) + 1);
  });

  let best = '';
  let bestCount = 0;
  counts.forEach((count, timing) => {
    if (count > bestCount) {
      best = timing;
      bestCount = count;
    }
  });
  return best;
}

export function shiftDropdownOptions(groups: any[]): ShiftDropdownOption[] {
  if (!Array.isArray(groups)) return [];
  return groups
    .map((group: any) => {
      const name = String(group?.shift || group?.value || group?.name || group?.label || '').trim();
      if (!name) return null;
      const timing = workingShiftTiming(group);
      return {
        value: name,
        name,
        timing,
        label: timing ? `${name} ${timing}` : name,
      };
    })
    .filter((item): item is ShiftDropdownOption => !!item);
}
