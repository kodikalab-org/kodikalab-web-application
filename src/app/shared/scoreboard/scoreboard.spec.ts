import { TestBed } from '@angular/core/testing';
import { Scoreboard, ScoreboardCell } from '../../core/competitions-api';
import { KlScoreboard } from './scoreboard';
import { cellLabel, cellText, filterRows } from './scoreboard-model';

const cell = (over: Partial<ScoreboardCell>): ScoreboardCell => ({
  result: 'SIN_INTENTOS', attempts: 0, minutes: null, firstSolve: false, ...over,
});

function board(over: Partial<Scoreboard> = {}): Scoreboard {
  return {
    competitionId: 10,
    teamId: 1,
    eventName: 'Contest A',
    status: 'EN_CURSO',
    penaltyRule: 'ICPC_20_MIN',
    startsAt: null,
    endsAt: null,
    frozen: false,
    freezeStartsAt: null,
    liveView: false,
    problems: [
      { competitionProblemId: 101, letter: 'A', title: 'Suma', score: 1, balloonColor: '#ff0000' },
      { competitionProblemId: 102, letter: 'B', title: 'Grafos', score: 1, balloonColor: '#00ff00' },
      { competitionProblemId: 103, letter: 'C', title: 'DP', score: 1, balloonColor: '#0000ff' },
      { competitionProblemId: 104, letter: 'D', title: 'Mates', score: 1, balloonColor: '#ffff00' },
    ],
    rows: [
      {
        position: 1, userId: 7, fullName: 'Ana Pérez', solved: 2, score: 0, penaltyMinutes: 99,
        cells: [
          cell({ result: 'RESUELTO', attempts: 1, minutes: 25, firstSolve: true }),
          cell({ result: 'RESUELTO', attempts: 2, minutes: 39 }),
          cell({ result: 'EN_PROGRESO', attempts: 3 }),
          cell({ result: 'FROZEN', attempts: 1 }),
        ],
      },
      {
        position: 2, userId: 8, fullName: 'Luis Rojas', solved: 1, score: 0, penaltyMinutes: 40,
        cells: [cell({ result: 'RESUELTO', attempts: 1, minutes: 40 }), cell({}), cell({}), cell({})],
      },
      {
        position: 2, userId: 9, fullName: 'Marta Díaz', solved: 1, score: 0, penaltyMinutes: 40,
        cells: [cell({}), cell({ result: 'RESUELTO', attempts: 1, minutes: 40 }), cell({}), cell({})],
      },
    ],
    ...over,
  };
}

describe('KlScoreboard', () => {
  function render(data: Scoreboard, myUserId: number | null = 7, countdown = '') {
    const fixture = TestBed.createComponent(KlScoreboard);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('myUserId', myUserId);
    fixture.componentRef.setInput('countdown', countdown);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('paints each problem header with the balloon color the API sends and its letter', () => {
    const { root } = render(board());
    const heads = Array.from(root.querySelectorAll<HTMLElement>('thead th')).slice(2, 6);
    expect(heads.map((th) => th.textContent!.trim())).toEqual(['A', 'B', 'C', 'D']);
    const colors = heads.map((th) => th.querySelector<HTMLElement>('.sb-balloon')!.style.backgroundColor);
    expect(colors).toEqual(['rgb(255, 0, 0)', 'rgb(0, 255, 0)', 'rgb(0, 0, 255)', 'rgb(255, 255, 0)']);
    expect(heads[1].getAttribute('aria-label')).toBe('Problema B: Grafos');
  });

  it('prints attempts/minute for accepted, attempts/- for failed and attempts/? for frozen cells', () => {
    const { root } = render(board());
    const cells = Array.from(root.querySelectorAll('tbody tr')[0].querySelectorAll<HTMLElement>('td.sb-cell'));
    expect(cells.map((td) => td.textContent!.trim())).toEqual(['1/25★', '2/39', '3/-', '1/?']);
    expect(cells[0].classList).toContain('sb-ok');
    expect(cells[2].classList).toContain('sb-fail');
    expect(cells[3].classList).toContain('sb-wait');
    expect(cells[1].style.getPropertyValue('--bc')).toBe('#00ff00');
  });

  it('marks the first solver with a star and describes every cell for assistive technology', () => {
    const { root } = render(board());
    const cells = Array.from(root.querySelectorAll('tbody tr')[0].querySelectorAll<HTMLElement>('td.sb-cell'));
    expect(cells[0].querySelector('.sb-star')).not.toBeNull();
    expect(cells[1].querySelector('.sb-star')).toBeNull();
    expect(cells[0].getAttribute('aria-label')).toBe('A: aceptado en el intento 1, minuto 25, primero en resolverlo');
    expect(cells[1].getAttribute('aria-label')).toBe('B: aceptado en el intento 2, minuto 39');
    expect(cells[2].getAttribute('aria-label')).toBe('C: 3 intentos sin aceptar');
    expect(cells[3].getAttribute('aria-label')).toContain('resultado oculto por el congelamiento');
    const empty = root.querySelectorAll('tbody tr')[1].querySelectorAll('td.sb-cell')[1];
    expect(empty.textContent!.trim()).toBe('');
    expect(empty.getAttribute('aria-label')).toBe('B: sin intentos');
  });

  it('shows Total and Pen. and prints a tied position once followed by =', () => {
    const { root } = render(board());
    const rows = root.querySelectorAll('tbody tr');
    const head = root.querySelector('thead')!.textContent!;
    expect(head).toContain('Total');
    expect(head).toContain('Pen.');
    const tail = (row: Element) => Array.from(row.querySelectorAll('td')).slice(-2).map((td) => td.textContent!.trim());
    expect(tail(rows[0])).toEqual(['2', '99']);
    const positions = Array.from(rows).map((row) => row.querySelector('td')!.textContent!.trim());
    expect(positions).toEqual(['1', '2', '=']);
    expect(rows[2].querySelector('td')!.getAttribute('aria-label')).toBe('Puesto 2, empatado');
  });

  it('shows Puntos instead of the penalty for IOI contests', () => {
    const { root } = render(board({ penaltyRule: 'IOI_POINTS' }));
    expect(root.querySelector('thead')!.textContent).toContain('Puntos');
    expect(root.querySelector('thead')!.textContent).not.toContain('Pen.');
  });

  it('highlights only the signed-in user row', () => {
    const { root } = render(board(), 8);
    const rows = Array.from(root.querySelectorAll('tbody tr'));
    expect(rows.map((row) => row.getAttribute('aria-current'))).toEqual([null, 'true', null]);
    expect(rows[1].classList).toContain('sb-mine');
  });

  it('shows the frozen banner with the freeze time, and the live view note for the coach', () => {
    const frozen = { frozen: true, freezeStartsAt: '2026-11-29T15:30:00-05:00' };
    const view = render(board(frozen)).root;
    expect(view.textContent).toMatch(/Marcador congelado desde \d{2}:\d{2}/);
    expect(view.textContent).not.toContain('Vista en vivo');
    const live = render(board({ ...frozen, liveView: true })).root;
    expect(live.textContent).toContain('Vista en vivo');
    expect(live.textContent).not.toContain('Marcador congelado desde');
  });

  it('does not show the freeze banner once the contest is finished', () => {
    const { root } = render(board({ frozen: true, status: 'FINALIZADA', freezeStartsAt: '2026-11-29T15:30:00-05:00' }));
    expect(root.textContent).not.toContain('Marcador congelado');
    expect(root.textContent).toContain('Finalizado');
    expect(root.textContent).toContain('Concurso finalizado');
  });

  it('filters by participant ignoring case and accents and reports the count', () => {
    const { fixture, root } = render(board());
    expect(root.textContent).toContain('3 participantes');
    const input = root.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'perez';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelectorAll('tbody tr').length).toBe(1);
    expect(root.textContent).toContain('1 de 3 participantes');
    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector('table')).toBeNull();
    expect(root.textContent).toContain('Ningún participante coincide');
  });

  it('shows the state chip and the countdown given by the page', () => {
    const { root } = render(board(), 7, 'Termina en 1 h 5 min');
    expect(root.querySelector('header')!.textContent).toContain('En curso');
    expect(root.querySelector('header')!.textContent).toContain('Termina en 1 h 5 min');
  });

  it('explains an empty scoreboard and keeps the legend', () => {
    const { root } = render(board({ rows: [] }));
    expect(root.textContent).toContain('Todavía no hay participantes');
    expect(root.querySelector('table')).toBeNull();
    expect(root.querySelector('ul[aria-label="Leyenda del marcador"]')).not.toBeNull();
  });

  it('keeps public live contests readable: positions and totals as the API sends them', () => {
    const { root } = render(board({ rows: board().rows.slice(0, 2) }), null);
    const rows = root.querySelectorAll('tbody tr');
    expect(Array.from(rows).map((r) => r.querySelector('td')!.textContent!.trim())).toEqual(['1', '2']);
    expect(Array.from(rows).map((r) => r.querySelector('.sb-total')!.textContent!.trim())).toEqual(['2', '1']);
    expect(root.querySelector('tr[aria-current="true"]')).toBeNull();
  });
});

describe('scoreboard model', () => {
  it('formats cell text and labels, treating pending verification like a hidden result', () => {
    expect(cellText({ result: 'PENDIENTE', attempts: 2, minutes: null })).toBe('2/?');
    expect(cellText({ result: 'SIN_INTENTOS', attempts: 0, minutes: null })).toBe('');
    expect(cellLabel('D', cell({ result: 'PENDIENTE', attempts: 1 }))).toBe('D: 1 intento, pendiente de verificación');
  });

  it('filters rows without mutating the source', () => {
    const rows = board().rows;
    expect(filterRows(rows, '  ').length).toBe(3);
    expect(filterRows(rows, 'diaz').map((r) => r.userId)).toEqual([9]);
  });
});
