import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { Auth } from './auth';
import { App } from './app';

describe('App', () => {
  const prijavljen = signal(false);

  beforeEach(async () => {
    prijavljen.set(false);
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: { isLoggedIn: prijavljen, email: signal('mmarkovic@raf.rs'), logout: vi.fn() } }
      ]
    }).compileComponents();
  });

  it('should create the app', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it('bez prijave nema navigacije', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('nav')).toBeNull();
  });

  it('kad je prijavljen prikazuje navigaciju sa emailom', async () => {
    prijavljen.set(true);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const nav = fixture.nativeElement.querySelector('nav') as HTMLElement;
    expect(nav.textContent).toContain('LMS Monitoring');
    expect(nav.textContent).toContain('mmarkovic@raf.rs');
  });
});
