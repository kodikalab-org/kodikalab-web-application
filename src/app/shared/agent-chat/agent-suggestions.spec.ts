import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AgentSuggestions } from './agent-suggestions';

describe('Agent suggestions', () => {
  const label = 'Recomiéndame problemas para un integrante';

  async function render(coach: boolean) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(AgentSuggestions);
    fixture.componentRef.setInput('coach', coach);
    await fixture.whenStable();
    const chip = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === label);
    return { fixture, chip };
  }

  it('lets a coach finish a request for one member in the message box without sending it', async () => {
    const { fixture, chip } = await render(true);
    const written: string[] = [];
    fixture.componentInstance.prefill.subscribe((text) => written.push(text));

    chip!.click();

    expect(written).toEqual(['Recomiéndame problemas para el integrante ']);
    TestBed.inject(HttpTestingController).verify();
  });

  it('does not offer it to a practitioner', async () => {
    const { chip } = await render(false);

    expect(chip).toBeUndefined();
  });
});
