import { chipTone, dotTone } from '@/components/calendar/CalendarItemRow';
import { WEEKDAYS, type CalendarItem, type GridDay } from '@/lib/calendar';

const longDay = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

interface Props {
  grid: GridDay[];
  days: Map<string, CalendarItem[]>;
  today: string;
  selected: string;
  onSelect: (key: string) => void;
}

/**
 * Six weeks, Monday first. On a wide screen each day shows its first two things by name and "+n more"; on a phone it shows a dot for
 * each, and the day's list sits below the grid. Choosing a day selects it; the list for it is the calendar's other half.
 */
export function MonthGrid({ grid, days, today, selected, onSelect }: Props) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="grid grid-cols-7 gap-px bg-border" role="group" aria-label="Days of the month">
        {WEEKDAYS.map((name) => (
          <div key={name} aria-hidden className="bg-sunken py-2 text-center text-2xs font-bold tracking-wide text-muted-foreground uppercase">
            {name}
          </div>
        ))}
        {grid.map((cell) => {
          const items = days.get(cell.key) ?? [];
          const isToday = cell.key === today;
          const isSelected = cell.key === selected;
          const shown = items.slice(0, 2);
          return (
            <button
              key={cell.key}
              type="button"
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${longDay(cell.key)}${items.length > 0 ? `, ${items.length} ${items.length === 1 ? 'item' : 'items'}` : ''}`}
              onClick={() => onSelect(cell.key)}
              className={`relative flex min-h-16 flex-col gap-1 p-1 text-left transition sm:min-h-28 sm:p-1.5 ${cell.inMonth ? (cell.weekend ? 'bg-sunken/60' : 'bg-card') : 'bg-sunken text-muted-foreground'} hover:bg-accent ${
                isSelected ? 'z-10 ring-2 ring-ring ring-inset' : ''
              }`}
            >
              <span className="flex items-center justify-between">
                <span className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-bold ${isToday ? 'bg-primary text-primary-foreground' : cell.inMonth ? '' : 'opacity-60'}`}>{cell.day}</span>
                {items.length > 0 && <span className="hidden pr-1 text-2xs font-semibold text-muted-foreground sm:inline">{items.length}</span>}
              </span>
              {items.length > 0 && (
                <>
                  <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                    {shown.map((item) => (
                      <span key={item.id} className={`truncate rounded px-1.5 py-0.5 text-2xs font-semibold ${chipTone(item)} ${cell.inMonth ? '' : 'opacity-70'}`}>
                        {item.time ? `${item.time} ` : ''}
                        {item.title}
                      </span>
                    ))}
                    {items.length > shown.length && <span className="px-1 text-2xs font-semibold text-muted-foreground">{`+${items.length - shown.length} more`}</span>}
                  </span>
                  <span className="flex flex-wrap gap-0.5 px-0.5 sm:hidden" aria-hidden>
                    {items.slice(0, 4).map((item) => (
                      <span key={item.id} className={`size-1.5 rounded-full ${dotTone(item)}`} />
                    ))}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
