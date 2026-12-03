import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { API_URL } from '../../core/api';
import { rememberReturn } from '../../core/return-url';
import { Session } from '../../core/session';
import { Login } from './login/login';
import { Registro } from './registro/registro';

const auth = { message: 'ok', email: 'ana@upc.edu.pe', role: 'PRACTICANTE', token: 't', expiresIn: 3600 };
const profile = { message: 'ok', profile: { email: auth.email, role: 'PRACTICANTE' } };

describe('Navigation after signing in', () => {
  let http: HttpTestingController;
  let url: string;
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
  });
  afterEach(() => {
    TestBed.inject(Session).logout();
    sessionStorage.clear();
  });

  async function fill(component: typeof Login | typeof Registro, values: object, method: string) {
    const fixture = TestBed.createComponent<Login | Registro>(component);
    await fixture.whenStable();
    const instance = fixture.componentInstance as unknown as Record<string, any>;
    instance['form'].patchValue(values);
    return { fixture, done: instance[method]() as Promise<void>, root: fixture.nativeElement as HTMLElement };
  }
  const credentials = { email: auth.email, password: 'Secreta123' };
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  it('registration never reports a failed sign-in when only the next screen failed to open', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
    const { fixture, done, root } = await fill(Registro,
      { ...credentials, firstName: 'Ana', lastName: 'Perez', confirmPassword: 'Secreta123', terms: true }, 'registrar');
    http.expectOne(`${url}/auth/register`).flush(auth);
    await tick();
    http.expectOne(`${url}/auth/login`).flush(auth);
    await done;
    await fixture.whenStable();
    expect(root.textContent).not.toContain('no pudimos iniciar sesión');
    expect(root.textContent).toContain('ya iniciaste sesión, pero no pudimos abrir la siguiente pantalla');
  });

  it('login says the session is open when only the next screen failed', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockRejectedValue(new Error('chunk'));
    const { fixture, done, root } = await fill(Login, credentials, 'ingresar');
    http.expectOne(`${url}/auth/login`).flush(auth);
    await tick();
    http.expectOne(`${url}/users/me`).flush(profile);
    await done;
    await fixture.whenStable();
    expect(root.textContent).toContain('Iniciaste sesión, pero no pudimos abrir la siguiente pantalla');
  });

  async function signIn() {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const { done } = await fill(Login, credentials, 'ingresar');
    http.expectOne(`${url}/auth/login`).flush(auth);
    await tick();
    http.expectOne(`${url}/users/me`).flush(profile);
    await done;
    return navigate;
  }

  it('returns to the page that asked for the session, once', async () => {
    rememberReturn('/grupos/3?tab=problemas', auth.email);
    expect(await signIn()).toHaveBeenCalledWith('/grupos/3?tab=problemas');
  });

  it('ignores a page remembered for another account', async () => {
    rememberReturn('/grupos/3', 'otra@upc.edu.pe');
    expect(await signIn()).toHaveBeenCalledWith('/inicio');
  });
});
