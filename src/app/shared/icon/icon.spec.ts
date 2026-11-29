import { TestBed } from '@angular/core/testing';
import { Icon } from './icon';

describe('Icon', () => {
  it('draws the requested shape, hidden from assistive technology and without text', async () => {
    const fixture = TestBed.createComponent(Icon);
    fixture.componentRef.setInput('name', 'copy');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.textContent!.trim()).toBe('');
    expect(host.querySelector('path')!.getAttribute('d')).toContain('M9 9');
    expect(host.querySelector('svg')!.getAttribute('width')).toBe('18');
  });
});
