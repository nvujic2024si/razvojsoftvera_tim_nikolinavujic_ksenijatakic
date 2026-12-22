import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { Auth } from '../auth';
import { Login } from './login';

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let component: Login;
  const auth = { login: vi.fn() };

  beforeEach(async () => {
    auth.login.mockReset();
    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [provideRouter([]), { provide: Auth, useValue: auth }]
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('dugme je isključeno dok se ne unesu email i lozinka', async () => {
    const dugme = fixture.nativeElement.querySelector('button[type=submit]') as HTMLButtonElement;
    expect(dugme.disabled).toBe(true);
    component.email.set('n@raf.rs');
    component.lozinka.set('lozinka123');
    await fixture.whenStable();
    expect(dugme.disabled).toBe(false);
  });

  it('uspešna prijava vodi na monitoring', () => {
    auth.login.mockReturnValue(of(undefined));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.email.set('n@raf.rs');
    component.lozinka.set('lozinka123');
    component.prijaviSe();
    expect(auth.login).toHaveBeenCalledWith('n@raf.rs', 'lozinka123');
    expect(navigate).toHaveBeenCalledWith(['/monitoring']);
  });

  it('prikazuje poruku servera kad su podaci pogrešni', async () => {
    const err = new HttpErrorResponse({ status: 401, error: { detail: 'Pogrešan email ili lozinka' } });
    auth.login.mockReturnValue(throwError(() => err));
    component.email.set('n@raf.rs');
    component.lozinka.set('pogresna');
    component.prijaviSe();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.alert-y2k').textContent).toContain('Pogrešan email ili lozinka');
    expect(component.ucitavanje()).toBe(false);
  });

  it('prikazuje poruku kad se prijavi student', async () => {
    auth.login.mockReturnValue(throwError(() => new Error('Monitoring je dostupan samo nastavnicima.')));
    component.email.set('s@raf.rs');
    component.lozinka.set('x');
    component.prijaviSe();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.alert-y2k').textContent).toContain('samo nastavnicima');
  });
});
