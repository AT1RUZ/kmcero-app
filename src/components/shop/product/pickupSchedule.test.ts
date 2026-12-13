import { parsePickupSchedule, weekdayLabelKey } from './pickupSchedule';

const dayLabel = (i: number) =>
  ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][i] ?? 'Lunes';

describe('parsePickupSchedule', () => {
  it('devuelve vacío sin texto', () => {
    expect(parsePickupSchedule('', dayLabel)).toEqual([]);
    expect(parsePickupSchedule('   ', dayLabel)).toEqual([]);
  });

  it('muestra texto libre como una línea', () => {
    expect(parsePickupSchedule('09:00 – 17:00', dayLabel)).toEqual([
      { label: '09:00 – 17:00' },
    ]);
  });

  it('parte líneas con día: horario', () => {
    expect(
      parsePickupSchedule('Lunes: 09:00 – 17:00\nMartes: 10:00 – 18:00', dayLabel),
    ).toEqual([
      { label: 'Lunes', hours: '09:00 – 17:00' },
      { label: 'Martes', hours: '10:00 – 18:00' },
    ]);
  });

  it('parsea JSON por día', () => {
    const raw = JSON.stringify({
      monday: '09:00-17:00',
      friday: { open: '10:00', close: '14:00' },
    });
    expect(parsePickupSchedule(raw, dayLabel)).toEqual([
      { label: 'Lunes', hours: '09:00-17:00' },
      { label: 'Viernes', hours: '10:00 – 14:00' },
    ]);
  });

  it('weekdayLabelKey acota el índice', () => {
    expect(weekdayLabelKey(0)).toBe('product_modal_weekday_mon');
    expect(weekdayLabelKey(6)).toBe('product_modal_weekday_sun');
    expect(weekdayLabelKey(99)).toBe('product_modal_weekday_sun');
  });
});
